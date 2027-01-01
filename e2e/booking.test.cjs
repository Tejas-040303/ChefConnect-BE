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
  const { config, matrix } = require('./travel-fixture.cjs');
  Object.assign(process.env, config);
  const travel = backend('./services/travel');
  let blockedLeg = 0, calls = 0, offline = false, returnSeconds = 900;
  t.mock.method(travel, 'routing', () => async () => {
    calls++;
    if (offline) throw Error('offline');
    const sample = matrix();
    if (blockedLeg > 0 && --blockedLeg === 0) sample.distances[0][1] = 20000;
    sample.durations[1][0] = returnSeconds;
    return sample;
  });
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
    const recommendations = await call('/customer/recommendations/recommended-chefs', buyer);
    assert.ok(!recommendations.some(c => c._id === chef._id));
    await Chef.updateOne({ _id: chef._id }, { isAvailable: true });
  });

  await t.test('travel preview enforces ownership, coverage, chef opt-in and hard limits', async () => {
    const path = '/api/v2/serviceability';
    const input = { chefId: chef._id, service: 'home_visit' };
    const check = () => call(path, buyer, input, 200, 'POST');
    await call(path, null, input, 401, 'POST');
    await call(path, cook, input, 403, 'POST');
    await call(path, buyer, { ...input, latitude: 40 }, 400, 'POST');
    assert.equal((await check()).code, 'address_required');
    const point = { revision: 0, address: 'Gate', country: 'Japan', source: 'manual',
      confirmed: true, latitude: 35.6, longitude: 139.7 };
    const limits = { maxKm: 10, maxMinutes: 30 };
    await call('/customer/locations', buyer, { ...point, travel: limits }, 400, 'PUT');
    await call('/customer/locations', buyer, point, 200, 'PUT');
    const base = { ...point, latitude: 35.62 };
    const saveBase = data => call('/chef/locations', cook, { ...base, ...data }, 200, 'PUT');
    await saveBase({});
    assert.equal((await check()).code, 'unavailable');
    await saveBase({ revision: 1, travel: limits, latitude: 40 });
    assert.equal((await check()).code, 'unavailable');
    assert.equal(calls, 0);
    await saveBase({ revision: 2, travel: limits });
    assert.deepEqual(await check(), { code: 'within_limits', bookingEnabled: false });
    await saveBase({ revision: 3, travel: { ...limits, maxKm: 4 } });
    assert.equal((await check()).code, 'travel_limit');
    assert.equal(calls, 2);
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
    const { paymentAttempt } = await submit(200);
    await submit(409);
    await call(receipt, cook, { paymentMethod: 'Cash', paymentAttempt }, 200, 'PUT');
    await submit(409);
    await call(receipt, cook, { paymentMethod: 'Cash' }, 404, 'PUT');
    assert.equal((await Order.findById(order._id)).isPaid, true);
  });

  const paymentPath = '/customer/payment/direct_payment';
  const decisionPath = '/chef/payment/verify_chef_payment';
  async function completed(weeks) {
    const date = new Date(monday);
    date.setUTCDate(date.getUTCDate() + weeks * 7);
    const order = await create({ selectedDate: date.toISOString().slice(0, 10) });
    await change(order._id, 'accept');
    await change(order._id, 'complete');
    return order._id;
  }

  await t.test('only configured payment methods and the booking customer can submit', async () => {
    const orderId = await completed(1);
    await Chef.updateOne({ _id: chef._id }, { paymentMethods: ['UPI', 'QR Code'] });
    for (const paymentMethod of ['Cash', 'QR Code', 'UPI']) {
      await call(paymentPath, buyer, { orderId, paymentMethod }, 400, 'POST');
      await call(path + '/' + orderId + '/payment', buyer, { paymentMethod }, 400, 'PUT');
    }
    await call(paymentPath, second, { orderId, paymentMethod: 'Cash' }, 403, 'POST');
    assert.equal((await Order.findById(orderId)).paymentHistory.length, 0);
  });

  await t.test('UPI rejection, QR retry, stale decisions and private receipt history', async () => {
    await Chef.updateOne({ _id: chef._id }, { upiId: 'test@example', qrCodeImage: 'https://images.example/qr' });
    const profile = '/customer/chefdetails/' + chef._id;
    const publicChef = await call(profile, second);
    assert.equal(publicChef.name, 'Cook');
    for (const key of ['phone', 'address', 'email', 'lastLogin', 'upiId', 'qrCodeImage', 'paymentPhoneNumber']) {
      assert.ok(!(key in publicChef), key);
    }
    await call(profile + '/qrcode', second, undefined, 404);
    const future = new Date(monday);
    future.setUTCDate(future.getUTCDate() + 84);
    const pending = await create({ selectedDate: future.toISOString().slice(0, 10) });
    assert.equal((await call(path + '/' + pending._id, buyer)).paymentInstructions, undefined);
    const list = await call(path + '/bookings', buyer);
    assert.ok(list.some(item => item._id === pending._id));
    assert.ok(list.every(item => !('email' in item.chef)));
    await cancel(pending._id);
    const orderId = await completed(2);
    const booking = path + '/' + orderId;
    await call(booking, second, undefined, 403);
    const instructions = (await call(booking, buyer)).paymentInstructions;
    assert.equal(instructions.upiId, 'test@example');
    assert.equal(instructions.qrCodeUrl, 'https://images.example/qr');
    const submit = (paymentMethod, status = 200) => call(paymentPath, buyer, { orderId, paymentMethod }, status, 'POST');
    const first = await submit('UPI');
    assert.equal((await call(booking, buyer)).paymentInstructions, undefined);
    const reject = { orderId, verified: false, paymentAttempt: first.paymentAttempt };
    await call(decisionPath, other, reject, 409, 'POST');
    await call(decisionPath, cook, reject, 200, 'POST');
    assert.equal((await Order.findById(orderId)).receipt, undefined);
    const retry = await submit('QR Code');
    assert.notEqual(retry.paymentAttempt, first.paymentAttempt);
    await call(decisionPath, cook, { ...reject, verified: true }, 409, 'POST');
    const receipt = '/chef/chefsideorder/payment-received/' + orderId;
    await call(receipt, cook, { paymentMethod: 'Cash', paymentAttempt: retry.paymentAttempt }, 404, 'PUT');
    await call(decisionPath, cook, { orderId, verified: true, paymentAttempt: retry.paymentAttempt }, 200, 'POST');
    await submit('QR Code', 409);
    assert.equal((await call(path + '/' + orderId, buyer)).paymentInstructions, undefined);
    const details = '/customer/payment/' + orderId + '/payment';
    await call(details, second, undefined, 403);
    const { payment } = await call(details, buyer);
    assert.deepEqual(payment.history.map(e => e.action), ['Submitted', 'Rejected', 'Submitted', 'Verified']);
    assert.equal(payment.receipt.number, 'CC-' + orderId);
    assert.equal(payment.receipt.amount, body.total);
    assert.equal(payment.receipt.method, 'QR Code');
    assert.deepEqual((await call(path + '/' + orderId, buyer)).receipt, payment.receipt);
  });

  await t.test('concurrent chef decisions create only one outcome', async () => {
    const orderId = await completed(3);
    const { paymentAttempt } = await call(paymentPath, buyer, { orderId, paymentMethod: 'UPI' }, 200, 'POST');
    const results = await Promise.all([true, false].map(verified => fetch(base + decisionPath, {
      method: 'POST', headers: { Authorization: 'Bearer ' + cook, 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId, verified, paymentAttempt }),
    })));
    assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
    const saved = await Order.findById(orderId);
    assert.equal(saved.paymentHistory.length, 2);
    assert.equal(saved.isPaid, results[0].ok);
    assert.equal(Boolean(saved.receipt), saved.isPaid);
  });

  const reviews = '/customer/reviews';
  const review = (orderId, fields = {}, status = 201, token = buyer) =>
    call(reviews, token, { chefId: chef._id, orderId, rating: 5, ...fields }, status, 'POST');
  const pay = async weeks => {
    const orderId = await completed(weeks);
    const { paymentAttempt } = await call(paymentPath, buyer, { orderId, paymentMethod: 'UPI' }, 200, 'POST');
    await call(decisionPath, cook, { orderId, paymentAttempt, verified: true }, 200, 'POST');
    return orderId;
  };
  await t.test('reviews require the booking customer, correct chef and paid completion', async () => {
    const id = await completed(4);
    await review(id, {}, 409);
    await review(id, {}, 404, second);
    await review(id, {}, 403, cook);
    await review(id, { chefId: new mongoose.Types.ObjectId().toString() }, 403);
    await Order.updateOne({ _id: id }, { paymentStatus: 'Completed', isPaid: false });
    await review(id, {}, 409);
    await Order.updateOne({ _id: id }, { status: 'Confirmed', isPaid: true });
    await review(id, {}, 409);
    await call(reviews + '/chef/' + chef._id, null, undefined, 401);
  });
  await t.test('review input validation and duplicate requests for one paid booking', async () => {
    const orderId = await pay(5);
    for (const fields of [{ rating: 0 }, { rating: 6 }, { rating: 1.5 }, { rating: '4' },
      { review: {} }, { review: 'x'.repeat(1001) }, { orderId: 'invalid' }]) {
      await review(orderId, fields, 400);
    }
    const send = () => fetch(base + reviews, {
      method: 'POST', headers: { Authorization: 'Bearer ' + buyer, 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId, chefId: chef._id, rating: 5, review: '  Great  ' }),
    });
    const results = await Promise.all([send(), send()]);
    assert.deepEqual(results.map(r => r.status).sort(), [201, 409]);
    await review(orderId, {}, 409);
    assert.equal((await call(path + '/' + orderId, buyer)).myReview.review, 'Great');
  });
  await t.test('parallel ratings on different bookings preserve the average and hide order IDs', async () => {
    const first = await pay(6);
    const secondId = await pay(7);
    await Promise.all([review(first, { rating: 2 }), review(secondId, { rating: 4, review: 'x'.repeat(1000) })]);
    const list = await call(reviews + '/chef/' + chef._id, second);
    assert.equal(list.length, 3);
    for (const item of list) {
      assert.equal(item.order, undefined);
      assert.equal(item.customer.email, undefined);
      assert.equal(item.customer._id, undefined);
    }
    const dashboard = await call('/customer/dashboard/chefDetails', buyer);
    const profile = await call('/chef/chefhprofile/me', cook);
    const recommendations = await call('/customer/recommendations/recommended-chefs', buyer);
    for (const data of [dashboard.find(c => c._id === chef._id),
      recommendations.find(c => c._id === chef._id), profile.chef]) {
      assert.equal(data.averageRating, 3.7);
      assert.equal(data.reviewCount, 3);
    }
  });

  await t.test('chef directions are limited to confirmed work across inbox, details and history', async () => {
    const input = { selectedDate: new Date(+monday + 154 * 86400000).toISOString().slice(0,10),
      specialInstructions: 'Private entry note' };
    const order = await create(input);
    const details = '/chef/customerorder/' + order._id;
    const checkHidden = item => {
      assert.equal(item._id, order._id);
      assert.equal(item.deliveryAddress, undefined);
      assert.equal(item.specialInstructions, undefined);
      assert.equal(item.customer.email, undefined);
    };
    checkHidden(await call(details, cook));
    for (const route of ['/chef/chefsideorder/', '/chef/customerorder/']) {
      const list = await call(route, cook);
      checkHidden(list.orders.find(item => item._id === order._id));
    }
    const accepted = await change(order._id, 'accept');
    assert.equal(accepted.deliveryAddress, body.deliveryAddress);
    assert.equal(accepted.specialInstructions, input.specialInstructions);
    assert.equal(accepted.customer.email, undefined);
    assert.equal((await call(details, cook)).deliveryAddress, body.deliveryAddress);
    await call(details, other, null, 403);
    checkHidden(await change(order._id, 'complete'));
    checkHidden(await call(details, cook));
    assert.equal((await call(path + '/' + order._id, buyer)).deliveryAddress, body.deliveryAddress);
    const payment = await call(paymentPath, buyer, { orderId: order._id, paymentMethod: 'UPI' }, 200, 'POST');
    const receipt = await call('/chef/chefsideorder/payment-received/' + order._id, cook,
      { paymentMethod: 'UPI', paymentAttempt: payment.paymentAttempt }, 200, 'PUT');
    checkHidden(receipt.order);
    assert.equal(receipt.order.receipt.amount, order.total);
    assert.equal(receipt.order.receipt.method, 'UPI');
    for (const route of ['/chef/chefsideorder/history','/chef/customerorder/history']) {
      const history = await call(route, cook);
      checkHidden((history.orders || history).find(item => item._id === order._id));
    }
  });

  await t.test('booking and payment alerts fire once and reconnect restores the queue', async () => {
    const WebSocket = backend('ws');
    const events = [];
    async function connect(token) {
      const socket = new WebSocket(base.replace('http:', 'ws:'));
      socket.on('message', raw => events.push(JSON.parse(raw)));
      await once(socket, 'open');
      socket.send(JSON.stringify({ type: 'AUTH', token }));
      await once(socket, 'message', { signal: AbortSignal.timeout(5000) });
      return socket;
    }
    const chefTab = await connect(cook);
    const customerTab = await connect(buyer);
    let restored;
    try {
      const orderId = await completed(8);
      await call('/chef/customerorder/', cook);
      const body = { orderId, paymentMethod: 'UPI' };
      await call(paymentPath, buyer, body, 200, 'POST');
      await call(paymentPath, buyer, body, 409, 'POST');
      await call('/customer/payment/notify_payment', buyer, { orderId }, 200, 'POST');
      chefTab.close();
      await once(chefTab, 'close');
      restored = await connect(cook);
      const queue = await call('/chef/chefsideorder/', cook);
      const claim = queue.orders.find(o => o._id === orderId);
      assert.equal(claim.paymentStatus, 'Awaiting Verification');
      await call(decisionPath, cook, { orderId, verified: true, paymentAttempt: claim.paymentAttempt }, 200, 'POST');
      customerTab.close();
      await once(customerTab, 'close');
      for (const type of ['NEW_ORDER', 'PAYMENT_NOTIFICATION', 'PAYMENT_VERIFICATION']) {
        assert.equal(events.filter(e => e.type === type).length, 1, type);
      }
      for (const event of events.filter(e => ['NEW_ORDER','ORDER_UPDATE'].includes(e.type))) {
        assert.doesNotMatch(JSON.stringify(event), /deliveryAddress|specialInstructions|allergies|email|visitRoute/);
      }
      assert.equal((await call(path + '/' + orderId, buyer)).isPaid, true);
    } finally {
      chefTab.terminate();
      customerTab.terminate();
      restored?.terminate();
    }
  });
  await t.test('booking retries share one hold and one alert across both creation routes', async () => {
    const socket = new (backend('ws'))(base.replace('http:', 'ws:'));
    const alerts = [], updates = [];
    socket.on('message', raw => {
      const message = JSON.parse(raw);
      if (['NEW_ORDER', 'ORDER_UPDATE'].includes(message.type)) updates.push(message.order);
      if (message.type === 'NEW_ORDER') alerts.push(message.order._id);
    });
    try {
      await once(socket, 'open');
      socket.send(JSON.stringify({ type: 'AUTH', token: cook }));
      await once(socket, 'message', { signal: AbortSignal.timeout(5000) });
      const key = randomBytes(16).toString('hex');
      const input = { ...body, selectedDate: new Date(+monday + 140 * 86400000).toISOString().slice(0, 10) };
      const send = (payload, token = buyer, suffix = '', requestKey = key) => fetch(base + path + suffix, {
        method: 'POST', body: JSON.stringify(payload),
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, 'Idempotency-Key': requestKey },
      });
      assert.equal((await send(input, buyer, '', 'bad')).status, 400);
      assert.equal((await send({ ...input, total: 1 })).status, 409);
      const responses = await Promise.all([send(input), send(input, buyer, '/create_order')]);
      assert.deepEqual(responses.map(r => r.status).sort(), [200, 201]);
      const first = await responses.find(r => r.status === 201).json();
      const retry = responses.find(r => r.status === 200);
      assert.equal(retry.headers.get('idempotency-replayed'), 'true');
      const same = await retry.json();
      assert.equal(same._id, first._id);
      assert.equal(same.timerExpiry, first.timerExpiry);
      assert.ok(!JSON.stringify(same).includes(key));
      assert.equal(await Order.countDocuments({ chef: chef._id, selectedDate: input.selectedDate }), 1);
      assert.equal((await send({ ...input, deliveryAddress: 'Changed' })).status, 409);
      assert.equal((await send(input, second)).status, 409);
      await cancel(first._id);
      const replay = await send(Object.fromEntries(Object.entries(input).reverse()));
      assert.equal(replay.status, 200);
      assert.equal((await replay.json()).status, 'Cancelled');
      const independent = await send(input, second);
      assert.equal(independent.status, 201);
      const other = await independent.json();
      assert.notEqual(other._id, first._id);
      await cancel(other._id, second);
      await call('/chef/customerorder/', cook);
      assert.deepEqual(alerts, [first._id, other._id]);
      assert.ok(updates.some(o => o._id === first._id && o.status === 'Cancelled'));
      assert.doesNotMatch(JSON.stringify(updates), /deliveryAddress|email|visitRoute|specialInstructions/);
    } finally {
      socket.terminate();
    }
  });

  await t.test('identity review, collision, suspension and expiry guard new commitments', async t => {
    body.selectedDate = new Date(monday.getTime() + 210 * 86400000).toISOString().slice(0, 10);
    const { randomUUID } = require('node:crypto');
    const { digest, cookieName } = backend('./middleware/authAdminMiddleware');
    const token = randomBytes(32).toString('hex');
    const { insertedId } = await mongoose.model('Admin').collection.insertOne({
      role: 'Admin', sessionHash: digest(token), sessionExpires: new Date(Date.now() + 60000),
    });
    const reference = randomUUID();
    const approval = { action: 'approve', revision: 0, reference, reason: 'checked',
      expiresAt: new Date(Date.now() + 365 * 86400000).toISOString() };
    const headers = { 'Content-Type': 'application/json', 'X-Admin-Request': '1', cookie: cookieName + '=' + token };
    await t.test('private dietary review is mandatory for the assigned chef, including admin status changes', async () => {
      const date = new Date(+monday + 203 * 86400000).toISOString().slice(0,10);
      const requirements = { selectedDate: date, allergies: ['Peanuts'], diet: 'Vegan' };
      await create({ ...requirements, allergies: [null] }, 400);
      const held = await create(requirements);
      const card = (await call('/chef/customerorder/', cook)).orders.find(o => o._id === held._id);
      assert.deepEqual(card.allergies, requirements.allergies);
      assert.equal(card.diet, 'Vegan');
      assert.ok(!('deliveryAddress' in card));
      const event = backend('./services/chefOrderView').orderEvent(card, 'NEW_ORDER');
      assert.doesNotMatch(JSON.stringify(event), /Peanuts|Vegan|allergies|deliveryAddress|visitRoute/);
      assert.deepEqual(event.order.capacity, { timeZone: backend('./services/visitClock').zone() });
      await change(held._id, 'accept', 409);
      const accept = (who, value, status) => call('/chef/customerorder/accept/' + held._id, who,
        { dietaryAcknowledged: value }, status, 'PUT');
      await accept(other, true, 404);
      await accept(cook, 'true', 409);
      const admin = await fetch(base + '/admin/track-order/update-status/' + held._id, {
        method: 'PATCH', headers, body: JSON.stringify({ status: 'Confirmed', dietaryAcknowledged: true }) });
      assert.equal(admin.status, 409);
      assert.equal((await Order.findById(held._id)).status, 'Pending');
      await accept(cook, true, 200);
      const updated = await Order.findById(held._id);
      assert.equal(updated.status, 'Confirmed');
      assert.ok(updated.dietaryAcknowledgedAt instanceof Date);
    });
    await t.test('a non-IST service zone drives the chef profile, discovery and stored visit day', async () => {
      const original = process.env.BOOKING_TIME_ZONE;
      const zone = 'America/Los_Angeles';
      try {
        process.env.BOOKING_TIME_ZONE = zone;
        assert.equal((await call('/chef/chefhprofile/me', cook)).chef.bookingTimeZone, zone);
        assert.equal((await call('/customer/discovery', buyer)).bookingTimeZone, zone);
        const date = new Date(+monday + 189 * 86400000).toISOString().slice(0,10);
        const visit = await create({ selectedDate: date, diet: 'Vegetarian' });
        const saved = await Order.findById(visit._id);
        assert.equal(saved.capacity.timeZone, zone);
        assert.equal(saved.selectedDate.toISOString().slice(0,10), date);
        await change(visit._id, 'accept', 409);
        await change(visit._id, 'reject');
      } finally {
        if (original === undefined) delete process.env.BOOKING_TIME_ZONE;
        else process.env.BOOKING_TIME_ZONE = original;
      }
    });
    const support = async (suffix, body, expected = 200, auth = headers) => {
      const response = await fetch(base + '/admin/recovery' + suffix, {
        method: body ? 'POST' : 'GET', headers: auth, body: body && JSON.stringify(body),
      });
      assert.equal(response.status, expected, suffix + ' ' + await response.clone().text());
      return response.json();
    };
    const decide = async (id, data, expected = 200) => {
      const response = await fetch(base + '/admin/identity/' + id, { method: 'POST', headers, body: JSON.stringify(data) });
      assert.equal(response.status, expected, await response.clone().text());
      return expected === 200 ? (await response.json()).state : null;
    };
    const previous = process.env.PROFESSIONAL_IDENTITY;
    try {
      process.env.PROFESSIONAL_IDENTITY = 'off';
      await decide(chef._id, approval, 404);
      process.env.PROFESSIONAL_IDENTITY = 'enforce';
      const url = '/customer/dashboard/chefDetails';
      const anonymous = await fetch(base + '/admin/identity/' + chef._id, {
        method: 'POST', headers: { 'X-Admin-Request': '1' },
      });
      assert.equal(anonymous.status, 401);
      const queue = async () => {
        const response = await fetch(base + '/admin/track-user', { headers });
        assert.equal(response.status, 200);
        return response.json();
      };
      assert.equal((await queue()).find(user => user._id === chef._id).identity.state, 'pending');
      await create({}, 409);
      assert.equal((await call(url, buyer)).length, 0);
      await call('/customer/chefdetails/' + chef._id, buyer, null, 404);
      await decide(chef._id, { ...approval, reference: 'invalid' }, 400);
      const alt = await Chef.findOne({ name: 'Other' });
      const extra = await Chef.create({ name: 'Third', email: 'third@example.test', password: password(), location: 'Mumbai' });
      const results = await Promise.all([decide(alt.id, approval), decide(extra.id, approval)]);
      assert.deepEqual(results.sort(), ['approved', 'duplicate']);
      const duplicate = await mongoose.model('IdentityReview').findOne({ state: 'duplicate' });
      assert.equal(duplicate.professional, undefined);
      const next = { ...approval, reference: randomUUID() };
      assert.equal(await decide(chef._id, next), 'approved');
      await decide(chef._id, next, 409);
      const list = await call(url, buyer);
      assert.equal(list.length, 1);
      assert.ok(!JSON.stringify(list).includes(next.reference));
      const adminList = await queue();
      assert.equal(adminList.find(user => user._id === chef._id).identity.state, 'approved');
      assert.ok(!JSON.stringify(adminList).includes(next.reference));
      await t.test('capacity preview, concurrent holds, schedule change and release', async t => {
        const previousMode = process.env.CAPACITY_MODE;
        const setSlot = s => Chef.updateOne({ _id: chef._id }, { 'schedule.0.slots': [s] });
        const request = { ...body, selectedDate: new Date(+monday + 280 * 86400000).toISOString().slice(0, 10) };
        const preview = (changes = {}, status = 200) =>
          call(path + '/availability', buyer, { ...request, ...changes }, status, 'POST');
        try {
          process.env.CAPACITY_MODE = 'off';
          await preview({}, 404);
          process.env.CAPACITY_MODE = 'preview';
          await setSlot({ ...slot, maxOrders: 5 });
          const discover = (who = buyer, changes = {}, status = 200) => call('/customer/discovery', who, {
            date: request.selectedDate, start: '09:00', guests: 2, hours: 2, ...changes,
          }, status, 'POST');
          await discover(buyer, {}, 404);
          process.env.DISCOVERY_PREVIEW = 'true';
          await discover(buyer, {}, 404);
          const count = await Order.countDocuments();
          const revision = (await Chef.findById(chef._id)).bookingRevision;
          assert.equal((await preview()).requiredMinutes, 46);
          await preview({ numberOfPeople: 9, duration: 1 }, 409);
          assert.equal(await Order.countDocuments(), count);
          assert.equal((await Chef.findById(chef._id)).bookingRevision, revision);
          process.env.CAPACITY_MODE = 'enforce';
          await t.test('home visit discovery checks ownership, route, workload and public fields', async t => {
            await discover(cook, {}, 403);
            await discover(buyer, { latitude: 1 }, 400);
            assert.equal((await discover(second)).code, 'address_required');
            assert.deepEqual((await discover()).ids, []);
            await call('/chef/locations', cook, { revision: 4, address: 'Gate', country: 'Japan',
              source: 'manual', confirmed: true, latitude: 35.62, longitude: 139.7,
              travel: { maxKm: 10, maxMinutes: 30 } }, 200, 'PUT');
            assert.deepEqual(await discover(), { code: 'checked', ids: [chef._id], next: null, bookingEnabled: false });
            process.env.VISIT_RANKING = 'true';
            const Customer = backend('./models/Customer/CustomerSchema');
            await Customer.updateOne({ name: 'Buyer' },
              { $set: { specialtiesPreferences: ['Indian'] } });
            process.env.VISIT_BALANCING = 'true';
            const ranked = await discover();
            assert.equal(ranked.balanced, true);
            assert.deepEqual(ranked.ids, [chef._id]);
            assert.deepEqual(Object.keys(ranked.reasons), [chef._id]);
            assert.ok(ranked.reasons[chef._id].includes('Matches your cuisine preferences'));
            assert.deepEqual((await discover(buyer, { guests: 9, hours: 1 })).ids, []);
            assert.equal((await discover(buyer, { after: chef._id })).code, 'restart');
            await t.test('road outage withholds results and the same search recovers', async () => {
              await call('/customer/locations', second, { revision: 0, address: 'Test', country: 'Japan',
                source: 'manual', confirmed: true, latitude: 35.61, longitude: 139.7 }, 200, 'PUT');
              offline = true;
              try {
                assert.deepEqual(await discover(second, {}, 503), { code: 'discovery_unavailable' });
              } finally { offline = false; }
              assert.deepEqual((await discover(second)).ids, [chef._id]);
            });
            await t.test('ranking outage returns only checked IDs without recommendation claims', async sub => {
              sub.mock.method(backend('./services/visitRanking'), 'recommend', async () => { throw Error('offline'); });
              assert.deepEqual(await discover(), { code: 'checked', ids: [chef._id], next: null, bookingEnabled: false });
            });
          });
          await t.test('bound visits reject stale entrances, blocked routes and failed rechecks', async sub => {
            process.env.BOOKING_TRAVEL = 'enforce';
            sub.after(() => { delete process.env.BOOKING_TRAVEL; offline = false; });
            const trip = { ...request, entranceRevision: 1, deliveryAddress: 'Gate',
              selectedDate: new Date(+monday + 245 * 86400000).toISOString().slice(0, 10) };
            await create(request, 409);
            await create({ ...trip, deliveryAddress: 'Different house' }, 409);
            await create({ ...trip, entranceRevision: 100 }, 409);
            offline = true;
            await create(trip, 503);
            offline = false;
            const hold = await create(trip);
            assert.equal(hold.visitRoute, undefined);
            const stored = await Order.findById(hold._id).select('+visitRoute');
            assert.equal(stored.visitRoute.inbound, 20);
            assert.equal(stored.visitRoute.outbound, 15);
            assert.ok(!JSON.stringify(stored.visitRoute).includes('coordinates'));
            offline = true;
            await change(hold._id, 'accept', 503);
            offline = false;
            const point = { revision: 1, address: 'Gate', country: 'Japan', source: 'manual',
              confirmed: true, latitude: 35.61, longitude: 139.7 };
            await call('/customer/locations', buyer, point, 200, 'PUT');
            await change(hold._id, 'accept', 409);
            const override = await fetch(base + '/admin/track-order/update-status/' + hold._id, {
              headers, method: 'PATCH', body: JSON.stringify({ status: 'Confirmed' }),
            });
            assert.equal(override.status, 409);
            assert.equal((await Order.findById(hold._id)).status, 'Pending');
            await cancel(hold._id);
            const next = await create({ ...trip, entranceRevision: 2 });
            await call('/chef/locations', cook, { ...point, revision: 5, travel: { maxKm: 4, maxMinutes: 30 } }, 200, 'PUT');
            await change(next._id, 'accept', 409);
            await cancel(next._id);
            await create({ ...trip, entranceRevision: 2 }, 409);
            await call('/chef/locations', cook, { ...point, revision: 6, travel: { maxKm: 10, maxMinutes: 45 } }, 200, 'PUT');
            returnSeconds = 1800;
            const longer = await create({ ...trip, entranceRevision: 2 });
            assert.equal(longer.capacity.travelMinutes, 35);
            returnSeconds = 2100;
            await change(longer._id, 'accept', 409);
            returnSeconds = 900;
            await change(longer._id, 'accept');
            const later = { ...slot, startTime: '12:30', endTime: '15:30' };
            await Chef.updateOne({ _id: chef._id }, { 'schedule.0.slots': [slot, later] });
            const follow = { ...trip, duration: 1, total: 460, entranceRevision: 2, selectedTimeSlot: { day: 'Monday', ...later } };
            blockedLeg = 2; // block only the customer-to-customer leg
            await preview(follow, 409);
            blockedLeg = 0;
            const { calendarVersion } = await preview(follow);
            assert.match(calendarVersion, /^[a-f0-9]{64}$/);
            await setSlot(later);
            await create({ ...follow, calendarVersion }, 409);
            const refreshed = await preview(follow);
            const pending = await create({ ...follow, calendarVersion: refreshed.calendarVersion });
            await cancel(pending._id);
            await preview(follow);
            await setSlot({ ...slot, maxOrders: 5 });
            await sub.test('dispatch requires readiness, valid travel, assigned actors and verified arrival', async t => {
              process.env.VISIT_DISPATCH = 'enforce';
              t.after(() => { delete process.env.VISIT_DISPATCH; offline = false; });
              const dispatch = backend('./services/dispatch');
              const hold = await create({ ...trip, entranceRevision: 2,
                selectedDate: new Date(+monday + 196 * 86400000).toISOString().slice(0,10) });
              const act = (action, revision, token, status = 200, extra = {}) =>
                call((token === cook || token === other ? '/chef' : '/customer') + '/dispatch/' + hold._id + '/' + action,
                  token, { revision, ...extra }, status, 'POST');
              await act('ready', 0, buyer, 404);
              await change(hold._id, 'accept');
              await act('ready', 0, buyer, 409);
              t.mock.method(dispatch, 'now', d => +d.start - 900000);
              await act('ready', 0, second, 404);
              await act('depart', 0, cook, 409);
              await act('arrive', 0, buyer, 403);
              await act('ready', 0, buyer);
              await act('depart', 1, other, 404);
              offline = true;
              await act('depart', 1, cook, 503);
              offline = false;
              await t.test('a late team service flags the next solo visit and blocks departure through handover', async t => {
                const Team = backend('./services/teamVisits');
                const next = await Order.findById(hold._id);
                const start = +next.dispatch.start - 3 * 3600000;
                const prior = await Team.create({ status: 'Confirmed', key: randomUUID(), customer: next.customer,
                  members: [{ chef: chef._id, capacity: { travelMinutes: 30 }, dispatch: {
                    state: 'working', start, startedAt: start + 45 * 60000, closes: start + 2 * 3600000, events: [] } }] });
                t.after(() => Team.deleteOne({ _id: prior._id }));
                const alert = async () => {
                  const response = await fetch(base + '/admin/track-order/dispatch', { headers });
                  assert.equal(response.status, 200);
                  return (await response.json()).find(a => a.order === prior.id);
                };
                const risk = await alert();
                assert.equal(risk.atRisk.order, hold._id);
                assert.equal(Date.parse(risk.atRisk.departure), +next.dispatch.start - next.capacity.travelMinutes * 60000);
                assert.doesNotMatch(JSON.stringify(risk), /deliveryAddress|allergies|visitRoute/);
                const blocked = await act('depart', 1, cook, 409);
                assert.match(blocked.message, /Another visit is still active/);
                assert.equal((await Order.findById(hold._id)).dispatch.state, 'ready');
                await Team.updateOne({ _id: prior._id }, { 'members.0.dispatch.state': 'handover' });
                assert.equal(await alert(), undefined);
                await backend('./services/visitOverruns').assertFree(next.chef, next._id, null);
              });
              const travel = await act('depart', 1, cook);
              await call('/customer/dispatch/' + hold._id, second, null, 404);
              assert.equal((await call('/customer/dispatch/' + hold._id, buyer)).state, 'travelling');
              assert.equal(travel.eta, travel.start);
              await act('depart', 1, cook, 409);
              await act('delay', 2, cook, 400, { delayMinutes: -3 });
              await act('delay', 2, cook, 200, { delayMinutes: 10 });
              await act('verify', 3, buyer, 409);
              await act('arrive', 3, cook);
              await change(hold._id, 'complete', 404);
              await call('/chef/chefsideorder/complete/' + hold._id, cook, {}, 404, 'PUT');
              const admin = await fetch(base + '/admin/track-order/update-status/' + hold._id, {
                method: 'PATCH', headers, body: JSON.stringify({ status: 'Completed' }) });
              assert.equal(admin.status, 404);
              const verified = await act('verify', 4, buyer);
              assert.deepEqual(verified.events.map(e => e.action), ['ready','depart','delay','arrive','verify']);
              assert.equal((await Order.findById(hold._id)).status, 'Confirmed');
              await act('verify', 4, buyer, 409);
              await change(hold._id, 'complete', 404);
              await act('start', 5, cook, 409, { safetyChecked: true });
              dispatch.now.mock.mockImplementation(d => +d.start + (d.state === 'verified' ? 0 : 3600000));
              await act('start', 5, cook, 400);
              await act('start', 5, buyer, 403);
              await act('start', 5, cook, 200, { safetyChecked: true });
              await act('acknowledge', 6, buyer, 409);
              await act('handover', 6, cook, 400, { meal: true });
              const record = await act('handover', 6, cook, 200, { meal: true, storage: true, cleanup: true });
              assert.equal(record.workedSeconds, 3600);
              await act('acknowledge', 7, second, 404);
              await act('acknowledge', 7, cook, 403);
              await change(hold._id, 'complete', 404);
              const snapshot = await Order.findById(hold._id).lean();
              assert.equal(snapshot.status, 'Confirmed');
              await t.test('case storage failure rolls back the stop and an earlier stop can be imported once', async t => {
                const legacy = await Order.create({ ...snapshot, _id: new mongoose.Types.ObjectId() });
                const recovery = backend('./services/recovery');
                const broken = t.mock.method(recovery, 'open', async () => { throw Error('Storage error'); });
                await call('/customer/dispatch/' + legacy.id + '/dispute', buyer,
                  { revision: 7, concern: 'safety' }, 500, 'POST');
                broken.mock.restore();
                assert.equal((await Order.findById(legacy.id)).dispatch.state, 'handover');
                assert.equal(await recovery.Case.countDocuments({ visit: legacy.id }), 0);
                await support('', { visit: legacy.id }, 409);
                await Order.updateOne({ _id: legacy.id }, { 'dispatch.state': 'review', 'dispatch.concern': 'safety' });
                const imported = await support('', { visit: legacy.id }, 201);
                assert.ok(imported.safety);
                await support('', { visit: legacy.id }, 409);
                const dashboard = await (await fetch(base + '/admin/stats', { headers })).json();
                assert.ok(dashboard.openVisitCases >= 1 && dashboard.urgentVisitCases >= 1);
                const alerts = await (await fetch(base + '/admin/track-order/dispatch', { headers })).json();
                assert.equal(alerts.find(a => a.order === legacy.id).caseId, imported.id);
                await support('/' + imported.id + '/claim', { revision: 0 });
                await support('/' + imported.id + '/resolve', { revision: 1, endVisit: true, message: 'Reviewed stop' });
              });
              const disputed = await Order.create({ ...snapshot, _id: new mongoose.Types.ObjectId() });
              const issue = '/customer/dispatch/' + disputed.id;
              await call(issue + '/dispute', buyer, { revision: 7, concern: 'incomplete' }, 200, 'POST');
              await call(issue + '/acknowledge', buyer, { revision: 8 }, 409, 'POST');
              assert.equal((await Order.findById(disputed.id)).dispatch.state, 'review');
              assert.equal((await call('/chef/customerorder/' + disputed.id, cook)).deliveryAddress, undefined);
              await t.test('stopped service opens one case, keeps replies private and requires an independent appeal', async () => {
                const list = await call('/customer/recovery', buyer);
                const row = list.cases.find(r => r.visit === disputed.id);
                assert.ok(row && !row.assigned && row.due && row.revision === 0);
                const ref = '/' + row.id;
                const endpoint = '/customer/recovery' + ref;
                const post = (action, revision, message, status = 200) =>
                  call(endpoint + '/' + action, buyer, { revision, message }, status, 'POST');
                await call(endpoint, second, null, 404);
                await call('/chef/recovery' + ref, other, null, 404);
                await call('/customer/recovery', second, { visit: disputed.id, reason: 'other', message: 'Test' }, 404, 'POST');
                await call('/customer/recovery', buyer, { visit: disputed.id, reason: 'other', message: 'Test' }, 409, 'POST');
                await post('resolve', 0, 'No', 403);
                await post('reply', 0, '  ', 400);
                await post('reply', 0, 'x'.repeat(1001), 400);
                await post('reply', 0, 'Customer private');
                await post('reply', 0, 'Stale', 409);
                const chefView = await call('/chef/recovery' + ref + '/reply', cook,
                  { revision: 1, message: 'Chef private' }, 200, 'POST');
                assert.doesNotMatch(JSON.stringify(chefView), /Customer private|customer|actor|owner|deliveryAddress/);
                await support(ref + '/resolve', { revision: 2, message: 'Unassigned' }, 403);
                const token2 = randomBytes(32).toString('hex');
                const backup = { ...headers, cookie: cookieName + '=' + token2 };
                await mongoose.model('Admin').collection.insertOne({ role: 'Admin', email: 'backup@example.test',
                  sessionHash: digest(token2), sessionExpires: new Date(Date.now() + 60000) });
                const race = await Promise.all([headers, backup].map(auth => fetch(base + '/admin/recovery' + ref + '/claim',
                  { method: 'POST', headers: auth, body: JSON.stringify({ revision: 2 }) })));
                assert.deepEqual(race.map(r => r.status).sort(), [200,409]);
                const [lead, next] = race[0].ok ? [headers,backup] : [backup,headers];
                await support(ref + '/claim', { revision: 3 }, 403, next);
                await support(ref + '/note', { revision: 3, message: 'Staff private' }, 200, lead);
                await support(ref + '/update', { revision: 4, message: 'Checking handover' }, 200, lead);
                const customerView = await call(endpoint, buyer);
                assert.doesNotMatch(JSON.stringify(customerView), /Chef private|Staff private|actor|decidedBy/);
                assert.deepEqual(customerView.events.map(e => e.message), [undefined,'Customer private','Checking handover']);
                const resolution = { revision: 5, message: 'Work left incomplete' };
                await support(ref + '/resolve', resolution, 400, lead);
                assert.equal((await Order.findById(disputed.id)).status, 'Confirmed');
                const decision = await support(ref + '/resolve', { ...resolution, endVisit: true }, 200, lead);
                assert.equal(decision.state, 'Resolved');
                assert.ok(decision.appealBy);
                const stopped = await Order.findById(disputed.id);
                assert.equal(stopped.status, 'Cancelled');
                assert.equal(stopped.cancellation.simulatedRefund, 0);
                assert.ok(stopped.dispatch.reviewClosedAt);
                assert.equal(stopped.paymentStatus, 'Pending');
                await post('appeal', 6, 'Please review again');
                await support(ref + '/claim', { revision: 7 }, 403, lead);
                await support(ref + '/claim', { revision: 7 }, 200, next);
                const final = await support(ref + '/resolve', { revision: 8, message: 'Decision upheld' }, 200, next);
                assert.equal(final.state, 'Closed');
                assert.deepEqual(final.events.map(e => e.action),
                  ['open','reply','reply','claim','note','update','resolve','appeal','claim','resolve']);
                assert.equal(final.events[3].actor, final.events[6].actor);
                assert.notEqual(final.events[6].actor, final.events[9].actor);
                await post('appeal', 9, 'Double appeal', 403);
                assert.equal((await Order.findById(disputed.id)).status, 'Cancelled');
              });
              await act('acknowledge', 7, buyer);
              const done = await Order.findById(hold._id);
              assert.equal(done.status, 'Completed');
              assert.equal(done.isPaid, false);
              await act('acknowledge', 7, buyer, 404);
              await t.test('safety escalation, overdue takeover and appeal timeout preserve paid service', async () => {
                const paid = await Order.create({ ...done.toObject(), _id: new mongoose.Types.ObjectId(),
                  isPaid: true, paymentStatus: 'Completed' });
                const data = { visit: paid.id, reason: 'quality', message: 'Review meal' };
                await call('/chef/recovery', other, data, 404, 'POST');
                const first = await call('/chef/recovery', cook, data, 201, 'POST');
                const ref = '/' + first.id;
                await support(ref + '/claim', { revision: 0 });
                await call('/customer/recovery' + ref + '/safety', buyer, { revision: 1, message: 'Allergy' }, 200, 'POST');
                const urgent = (await support('')).cases[0];
                assert.ok(urgent.safety && urgent.escalated && urgent.id === first.id);
                assert.ok(+new Date(urgent.due) <= Date.now() + 900000);
                await support(ref + '/escalate', { revision: 2, message: 'Handoff' });
                await support(ref + '/claim', { revision: 3 });
                const Case = mongoose.model('VisitCase');
                await Case.updateOne({ _id: first.id }, { due: new Date(0) });
                assert.ok((await support(ref)).actions.overdue);
                const token3 = randomBytes(32).toString('hex');
                await mongoose.model('Admin').collection.insertOne({ role: 'Admin', email: 'shift@example.test',
                  sessionHash: digest(token3), sessionExpires: new Date(Date.now() + 60000) });
                const shift = { ...headers, cookie: cookieName + '=' + token3 };
                await support(ref + '/claim', { revision: 4 }, 200, shift);
                await support(ref + '/note', { revision: 5, message: 'Former owner' }, 403);
                await support(ref + '/resolve', { revision: 5, message: 'Reviewed' }, 200, shift);
                await Case.updateOne({ _id: first.id }, { appealBy: new Date(0) });
                await call('/chef/recovery' + ref + '/appeal', cook, { revision: 6, message: 'Late' }, 403, 'POST');
                assert.deepEqual((await Order.findById(paid.id)).toObject(), paid.toObject());
              });
            });
            await sub.test('weekly visits reserve all selected dates or none, replay, move and skip independently', async t => {
              const regions = process.env.MARKETPLACE_REGIONS;
              t.after(() => { process.env.MARKETPLACE_REGIONS = regions; delete process.env.RECURRING_VISITS; });
              const url = path + '/series';
              const post = async (suffix, data, status, token = buyer, key = randomUUID()) => {
                const r = await fetch(base + url + suffix, { method: 'POST', body: JSON.stringify(data),
                  headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, 'Idempotency-Key': key } });
                assert.equal(r.status, status, await r.clone().text());
                return r.ok ? r.json() : null;
              };
              const dates = [301,308,322].map(n => new Date(+monday + n * 86400000).toISOString().slice(0,10));
              const series = { ...trip, entranceRevision: 2, dates };
              await post('/preview', series, 404);
              process.env.MARKETPLACE_REGIONS = JSON.stringify([{ region: 'fixture', services: ['home_visit','recurring_home'] }]);
              process.env.RECURRING_VISITS = 'enforce';
              await post('/preview', { ...series, dates: [dates[0], dates[0]] }, 400);
              const checked = await post('/preview', series, 200);
              series.versions = checked.visits.map(v => v.calendarVersion);
              const blocker = await create({ ...series, selectedDate: dates[2] });
              await post('', series, 409);
              assert.equal(await Order.countDocuments({ 'occurrence.series': { $exists: true } }), 0);
              await cancel(blocker._id);
              const key = randomUUID();
              t.after(() => { delete process.env.VISIT_DISPATCH; });
              process.env.VISIT_DISPATCH = 'enforce';
              const saved = await post('', series, 201, buyer, key);
              assert.equal(saved.visits.length, 3);
              assert.deepEqual(await post('', series, 200, buyer, key), saved);
              await post('', { ...series, total: 1 }, 409, buyer, key);
              const [first, middle, last] = saved.visits;
              const move = '/' + middle + '/move';
              const replacement = { date: new Date(+monday + 315 * 86400000).toISOString().slice(0,10) };
              await post(move, replacement, 409, second);
              await post(move, { date: dates[2] }, 409);
              assert.equal((await Order.findById(middle)).status, 'Pending');
              process.env.VISIT_DISPATCH = 'off';
              await post(move, replacement, 409);
              assert.equal((await Order.findById(middle)).status, 'Pending');
              process.env.VISIT_DISPATCH = 'enforce';
              const changed = await post(move, replacement, 201);
              assert.equal((await Order.findById(changed.visits[0])).dispatch.state, 'scheduled');
              assert.equal((await Order.findById(middle)).status, 'Cancelled');
              assert.equal((await Order.findById(changed.visits[0])).occurrence.revision, 2);
              await cancel(last);
              await change(first, 'accept');
              await post('/' + first + '/move', replacement, 409);
              assert.equal((await Order.findById(first)).status, 'Confirmed');
              await cancel(changed.visits[0]);
            });
            await sub.test('team holds share solo calendars and require unanimous acceptance', async t => {
              const url = '/customer/team-visits';
              const act = (hold, action, token, status = 200) => call(
                (action === 'cancel' ? url : '/chef/team-visits') + '/' + hold.id + '/' + action, token, {}, status, 'POST');
              const partnerToken = await signup('Chef', 'TeamPartner');
              const partner = await Chef.findOne({ name: 'TeamPartner' });
              const members = [chef._id, String(partner._id)].sort();
              process.env.TEAM_CHEFS = members.join(',');
              t.after(() => { delete process.env.TEAM_CHEFS; });
              const solo = { ...trip, entranceRevision: 2,
                selectedDate: new Date(+monday + 259 * 86400000).toISOString().slice(0, 10) };
              const payload = { date: solo.selectedDate, startTime: '09:00', endTime: '12:00',
                revision: 2, address: 'Gate', guests: 2, roster: process.env.TEAM_CHEFS };
              const send = (key = randomUUID()) => fetch(base + url, { method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + buyer, 'Idempotency-Key': key },
                body: JSON.stringify(payload) });
              const Team = mongoose.model('TeamVisit');
              assert.equal((await send()).status, 409);
              assert.equal(await Team.countDocuments(), 0);
              await Chef.updateOne({ _id: partner._id }, { isVerified: true, isAvailable: true,
                schedule: [{ day: 'Monday', isWorking: true, slots: [slot] }] });
              await mongoose.model('Professional').create({ primary: partner._id, reference: randomUUID(), expiresAt: approval.expiresAt });
              await call('/chef/locations', partnerToken, { ...point, revision: 0, travel: { maxKm: 10, maxMinutes: 45 } }, 200, 'PUT');
              assert.equal((await call(url, buyer)).slots.length, 1);
              const key = randomUUID();
              const first = await send(key);
              assert.equal(first.status, 201, await first.clone().text());
              const row = await first.json();
              assert.equal(row.address, undefined);
              assert.equal((await (await send(key)).json()).id, row.id);
              await create(solo, 409);
              await act(row, 'cancel', second, 409);
              assert.equal((await act(row, 'accept', cook)).status, 'Pending');
              await act(row, 'decline', partnerToken);
              const race = await Promise.all([send(), fetch(base + path, { method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + buyer },
                body: JSON.stringify(solo) })]);
              assert.deepEqual(race.map(x => x.status).sort(), [201,409]);
              if (race[0].ok) await act(await race[0].json(), 'cancel', buyer);
              else await cancel((await race[1].json())._id);
              const expired = await (await send()).json();
              await Team.updateOne({ _id: expired.id }, { timerExpiry: new Date(0) });
              await act(expired, 'accept', partnerToken, 409);
              process.env.VISIT_DISPATCH = 'enforce';
              t.after(() => { delete process.env.VISIT_DISPATCH; });
              t.mock.method(backend('./services/dispatch'), 'now', d => +d.start - 900000);
              const held = await (await send()).json();
              await act(held, 'accept', partnerToken);
              assert.equal((await act(held, 'accept', cook)).status, 'Confirmed');
              await create(solo, 409);
              await act(held, 'cancel', buyer, 409);
              const member = members.indexOf(chef._id);
              await call('/customer/dispatch/' + held.id + '/ready', buyer, { member, revision: 0 }, 200, 'POST');
              await call('/chef/dispatch/' + held.id + '/depart', partnerToken, { member, revision: 1 }, 404, 'POST');
              await call('/chef/dispatch/' + held.id + '/depart', cook, { member, revision: 1 }, 200, 'POST');
              await call('/customer/dispatch/' + held.id + '/report', buyer, { member, revision: 2 }, 200, 'POST');
              const team = await Team.findById(held.id);
              assert.equal(team.members[member].dispatch.state, 'review');
              assert.equal(team.members[1-member].dispatch.state, 'scheduled');
              const teamView = async token => (await call('/chef/team-visits', token)).visits.find(v => v.id === held.id);
              assert.equal((await teamView(cook)).address, undefined);
              assert.equal((await teamView(partnerToken)).address, payload.address);
              assert.equal((await teamView(partnerToken)).chefs[member].dispatch, undefined);
              const alerts = await fetch(base + '/admin/track-order/dispatch', { headers });
              assert.equal(alerts.status, 200);
              assert.ok((await alerts.json()).some(a => a.team && a.order === held.id && a.state === 'review'));
              await t.test('team cases stay private and closure cannot cancel an active teammate', async () => {
                const row = (await call('/chef/recovery', cook)).cases.find(c => c.visit === held.id);
                assert.equal(row.member, member);
                const ref = '/' + row.id;
                await call('/chef/recovery' + ref, partnerToken, null, 404);
                await support(ref + '/claim', { revision: 0 });
                const flagged = await support(ref + '/safety', { revision: 1, message: 'Internal safety check' });
                assert.equal(flagged.safety, true);
                assert.doesNotMatch(JSON.stringify(await call('/chef/recovery' + ref, cook)), /Internal safety check/);
                const end = { revision: 1, message: 'Stopped', endVisit: true };
                await support(ref + '/resolve', { ...end, revision: 2 }, 409);
                assert.equal((await support(ref)).revision, 2);
                await call('/chef/dispatch/' + held.id + '/blocked', partnerToken,
                  { member: 1-member, revision: 0, concern: 'safety' }, 200, 'POST');
                const otherCase = (await call('/chef/recovery', partnerToken)).cases.find(c => c.visit === held.id);
                assert.notEqual(otherCase.id, row.id);
                const partner = '/' + otherCase.id;
                assert.equal((await support(partner)).safety, true);
                await support(ref + '/resolve', { ...end, revision: 2 });
                assert.equal((await Team.findById(held.id)).status, 'Confirmed');
                await support(partner + '/claim', { revision: 0 });
                await support(partner + '/resolve', end);
                assert.equal((await Team.findById(held.id)).status, 'Cancelled');
              });
              const ready = team.toObject();
              for (const m of ready.members) {
                m.dispatch.state = 'handover';
                m.dispatch.revision = 6;
                m.dispatch.handedOverAt = new Date();
              }
              const cancellable = team.toObject();
              for (const m of cancellable.members) m.dispatch.state = 'scheduled';
              const extraTeam = await Team.create({ ...cancellable, key: randomUUID(), _id: new mongoose.Types.ObjectId() });
              const teamURL = '/customer/changes/' + extraTeam.id;
              const impact = await call(teamURL + '/preview', buyer, { team: true }, 200, 'POST');
              await call(teamURL + '/cancel', buyer, { team: true, version: impact.version, reason: 'plans' }, 200, 'POST');
              assert.equal((await Team.findById(extraTeam.id)).status, 'Cancelled');
              const group = await Team.create({ ...ready, key: randomUUID(), _id: new mongoose.Types.ObjectId() });
              const acknowledge = i => call('/customer/dispatch/' + group.id + '/acknowledge', buyer,
                { member: i, revision: 6 }, 200, 'POST');
              await acknowledge(0);
              assert.equal((await Team.findById(group.id)).status, 'Confirmed');
              await acknowledge(1);
              assert.equal((await Team.findById(group.id)).status, 'Completed');
              await t.test('confirmed changes preserve the original until consent, then swap or cancel once', async t => {
                const day = n => new Date(+monday + n * 86400000).toISOString().slice(0,10);
                const input = { ...solo, selectedDate: day(168) };
                const original = await create({ ...input, allergies: ['Soy'] });
                await call('/chef/customerorder/accept/' + original._id, cook, { dietaryAcknowledged: true }, 200, 'PUT');
                const path = '/customer/changes/' + original._id;
                const update = (suffix, data, status, user = buyer) => call(path + suffix, user, data, status, 'POST');
                await update('/preview', {}, 404, second);
                const quote = await update('/preview', {}, 200);
                assert.equal(quote.simulatedFee, 0);
                const proposal = { version: quote.version, date: day(175), chef: chef._id, consent: true };
                const heldChange = await update('/propose', proposal, 201);
                await create({ ...input, selectedDate: proposal.date }, 409);
                await t.test('turning enforcement off cannot double-book a proposed move', async () => {
                  const settings = ['CAPACITY_MODE','BOOKING_TRAVEL','VISIT_DISPATCH'].map(k => [k, process.env[k]]);
                  try {
                    for (const [key] of settings) process.env[key] = 'off';
                    const rejected = await create({ selectedDate: proposal.date }, 409, second);
                    assert.match(rejected.message, /enforced scheduling/);
                  } finally {
                    for (const [key, value] of settings) process.env[key] = value;
                  }
                });
                const respond = (id, action, who = cook, status = 200) =>
                  call('/chef/changes/' + id + '/' + action, who, { dietaryAcknowledged: true }, status, 'POST');
                await respond(heldChange.id, 'accept', partnerToken, 409);
                await respond(heldChange.id, 'decline');
                assert.equal((await Order.findById(original._id)).status, 'Confirmed');
                const next = await update('/propose', proposal, 201);
                const offer = (await call('/chef/changes', cook)).find(r => r.id === next.id);
                assert.deepEqual(offer.allergies, ['Soy']);
                await call('/chef/changes/' + next.id + '/accept', cook, {}, 409, 'POST');
                assert.equal((await Order.findById(original._id)).status, 'Confirmed');
                offline = true;
                try { await respond(next.id, 'accept', cook, 503); } finally { offline = false; }
                assert.equal((await Order.findById(original._id)).status, 'Confirmed');
                const { replacement } = await respond(next.id, 'accept');
                assert.equal((await Order.findById(original._id)).status, 'Cancelled');
                assert.equal((await Order.findById(replacement)).status, 'Confirmed');
                assert.ok((await Order.findById(replacement)).dietaryAcknowledgedAt);
                await respond(next.id, 'accept', cook, 409);
                const cancelURL = base + '/customer/changes/' + replacement + '/cancel';
                const race = await Promise.all([1,2].map(() => fetch(cancelURL, { method: 'POST',
                  headers: { Authorization: 'Bearer ' + buyer, 'Content-Type': 'application/json' },
                  body: JSON.stringify({ version: '0', reason: 'plans' }) })));
                assert.deepEqual(race.map(r => r.status).sort(), [200,409]);
                const restored = await create({ ...input, selectedDate: proposal.date });
                await cancel(restored._id);
                const source = await create(input);
                await change(source._id, 'accept');
                const Dish = backend('./models/Chef/DishSchema');
                const dish = await Dish.create({ chef: partner._id, name: 'Curry', price: 200,
                  category: 'Veges', subCategory: 'Paneer' });
                await Chef.updateOne({ _id: partner._id }, { dishes: [dish._id] });
                const url = '/customer/changes/' + source._id;
                const replace = { ...proposal, chef: partner.id, date: day(168) };
                const swap = await call(url + '/propose', buyer, replace, 201, 'POST');
                const inbox = await call('/chef/changes', partnerToken);
                assert.equal(inbox[0].id, swap.id);
                assert.equal(inbox[0].deliveryAddress, undefined);
                const assigned = await respond(swap.id, 'accept', partnerToken);
                assert.ok((await Order.findById(assigned.replacement)).chef.equals(partner._id));
                const history = await call('/chef/chefsideorder/history', cook);
                const previousVisit = history.orders.find(o => o._id === source._id);
                assert.equal(previousVisit.deliveryAddress, undefined);
                assert.equal(previousVisit.customer.email, undefined);
                const newPath = '/chef/changes/' + assigned.replacement;
                await call(newPath + '/cancel', cook, { version: '0', reason: 'unavailable' }, 404, 'POST');
                await call(newPath + '/cancel', partnerToken, { version: '0', reason: 'unavailable' }, 200, 'POST');
              });
              delete process.env.TEAM_CHEFS;
              assert.equal((await send()).status, 404);
              await create(solo, 409);
              assert.equal((await call(url, second)).visits.length, 0);
              await t.test('chef collaboration invitations, privacy, roles, expiry and publishing', t =>
                require('./collaborations.cjs')(t, { base, call, act, buyer, cook, partnerToken, other, chef,
                  partner, mongoose, monday, payload, create, solo }));
              await Chef.updateOne({ _id: partner._id }, { isVerified: false, isAvailable: false });
            });
          });
          await create({ ...request, numberOfPeople: 9, duration: 1, total: 670 }, 409);
          const responses = await Promise.all([buyer, second].map(token => fetch(base + path, {
            method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
            body: JSON.stringify(request),
          })));
          assert.deepEqual(responses.map(r => r.status).sort(), [201, 409]);
          assert.deepEqual((await discover()).ids, []);
          const held = await responses.find(r => r.ok).json();
          assert.equal(held.capacity.travelMinutes, 30);
          await t.test('flag rollback protects solo visits with spare legacy shift capacity', async () => {
            const winner = responses[0].ok ? buyer : second;
            try {
              for (const mode of ['off','preview']) {
                process.env.CAPACITY_MODE = mode;
                const blocked = await create(request, 409, winner === buyer ? second : buyer);
                assert.match(blocked.message, /enforced scheduling/);
                await change(held._id, 'accept', 409);
              }
              assert.equal((await Order.findById(held._id)).status, 'Pending');
            } finally { process.env.CAPACITY_MODE = 'enforce'; }
          });
          const moved = { ...slot, startTime: '09:15', maxOrders: 5 };
          await setSlot(moved);
          request.selectedTimeSlot = { ...moved, day: 'Monday' };
          await preview({}, 409);
          await create(request, 409);
          await change(held._id, 'accept', 404);
          await cancel(held._id, responses[0].ok ? buyer : second);
          await preview();
          const next = await create(request);
          await Order.updateOne({ _id: next._id }, { timerExpiry: new Date(0) });
          await preview();
        } finally {
          delete process.env.VISIT_BALANCING;
          delete process.env.VISIT_RANKING;
          delete process.env.DISCOVERY_PREVIEW;
          await setSlot(slot);
          if (previousMode === undefined) delete process.env.CAPACITY_MODE;
          else process.env.CAPACITY_MODE = previousMode;
        }
      });
      const order = await create();
      await decide(chef._id, { action: 'suspend', revision: 1, reason: 'safety' });
      await change(order._id, 'accept', 404);
      const override = await fetch(base + '/admin/track-order/update-status/' + order._id, {
        headers, method: 'PATCH', body: JSON.stringify({ status: 'Confirmed' }),
      });
      assert.equal(override.status, 404);
      assert.equal((await Order.findById(order._id)).status, 'Pending');
      await cancel(order._id);
      await create({}, 409);
      const self = await call('/chef/chefhprofile/me', cook);
      assert.equal(self.chef.identity.state, 'suspended');
      assert.ok(!JSON.stringify(self).includes(next.reference));
      const appeal = '/chef/chefhprofile/identity-appeal';
      await call(appeal, buyer, { revision: 2 }, 403, 'POST');
      await call(appeal, cook, { revision: 2 }, 204, 'POST');
      await call(appeal, cook, { revision: 2 }, 409, 'POST');
      assert.equal((await queue()).find(user => user._id === chef._id).identity.appealed, true);
      await decide(chef._id, { action: 'restore', revision: 2, reason: 'appeal' }, 409);
      await decide(chef._id, { action: 'restore', revision: 3, reason: 'appeal' });
      await decide(chef._id, { ...next, action: 'renew', revision: 4, expiresAt: new Date(Date.now() + 86400000).toISOString() });
      await create({}, 409);
      assert.equal(await mongoose.model('IdentityDecision').countDocuments({ actor: insertedId }), 6);
    } finally {
      if (previous === undefined) delete process.env.PROFESSIONAL_IDENTITY;
      else process.env.PROFESSIONAL_IDENTITY = previous;
    }
  });

});
