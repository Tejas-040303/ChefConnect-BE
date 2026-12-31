const test = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { MongoMemoryServer } = require('mongodb-memory-server-core');
const backend = require('node:module').createRequire(require.resolve('../backend/package.json'));
const express = backend('express');
const mongoose = backend('mongoose');
const random = () => randomBytes(32).toString('hex');

test('admin authorization and session lifecycle', async t => {
  const mongo = await MongoMemoryServer.create({ binary: { version: '7.0.24' } });
  t.after(async () => {
    await mongoose.disconnect();
    await mongo.stop();
  });
  await mongoose.connect(mongo.getUri('admin_test'));
  const origin = process.env.FRONTEND_URL = 'http://localhost:3000';
  process.env.JWT_SECRET = random();
  const Admin = backend('./models/Admin/AdminSchema');
  let offline = true;
  const outbox = [];
  t.mock.method(backend('nodemailer'), 'createTransport', () => ({
    async sendMail(mail) {
      if (offline) throw new Error('Simulated mail outage');
      outbox.push(mail);
      return { messageId: random() };
    }
  }));
  const app = express();
  app.use(express.json());
  app.use('/admin', backend('./routes/Admin/adminRoute'));
  const server = app.listen(0, '127.0.0.1');
  await require('node:events').once(server, 'listening');
  t.after(() => server.close());
  const request = (path, method = 'GET', data, headers = {}) =>
    fetch('http://127.0.0.1:' + server.address().port + '/admin/' + path, {
      method, body: JSON.stringify(data),
      headers: { origin, 'X-Admin-Request': '1', 'Content-Type': 'application/json', ...headers },
    });

  for (const role of [null, 'Customer', 'Chef']) {
    const token = role && backend('jsonwebtoken').sign({ role }, process.env.JWT_SECRET);
    const headers = token ? { authorization: 'Bearer ' + token } : {};
    for (const [path, method] of [
      ['stats'], ['recovery'], ['recovery/123/resolve', 'POST'], ['track-user/123/status', 'PATCH'], ['dashboard'], ['track-user'], ['track-order'], ['expense-sheet/orders-summary'],
      ['cheftraining'], ['queries'], ['complaints/messages'], ['expense-sheet/123', 'DELETE'],
      ['track-user/toggle-verification/123', 'PATCH'], ['logout', 'POST'],
    ]) {
      assert.equal((await request(path, method, undefined, headers)).status, 401, path);
    }
  }
  const account = { name: 'Tester', email: 'admin@example.org', password: random(), passkey: random() };
  const signup = data => request('signup', 'POST', data);
  delete process.env.ADMIN_PASSKEY;
  assert.equal((await signup(account)).status, 403);
  process.env.ADMIN_PASSKEY = account.passkey;
  assert.equal((await signup({ ...account, passkey: random() })).status, 403);
  const attempts = await Promise.all([signup(account), signup({ ...account, email: 'other@example.org' })]);
  assert.deepEqual(attempts.map(r => r.status).sort(), [201, 403]);
  assert.equal((await signup(account)).status, 403);
  const admin = await Admin.collection.findOne({});
  assert.equal(admin.passkey, undefined);
  await Admin.collection.updateOne({}, { $set: { passkey: random() } });
  const credentials = { email: admin.email, password: account.password };
  assert.equal((await request('login', 'POST', { ...credentials, password: random() })).status, 401);
  async function login() {
    const res = await request('login', 'POST', credentials);
    assert.equal(res.status, 200);
    const cookie = res.headers.get('set-cookie');
    assert.match(cookie, /HttpOnly/);
    assert.match(cookie, /SameSite=Strict/);
    return { cookie: cookie.split(';')[0] };
  }
  const first = await login();
  const call = (path, method, data) => request(path, method, data, first);
  const User = backend('./models/Comman/UserSchema');
  const chef = (await User.collection.insertOne({
    name: 'Test [Chef]', email: 'chef@example.org', role: 'Chef', status: 'active',
    isVerified: false, password: random(), sessionHash: random()
  })).insertedId;
  await t.test('Admin search, verification, suspension and session revocation', async () => {
    const users = await (await call('track-user?search=%5B')).json();
    assert.equal(users.length, 1);
    assert.ok(!('password' in users[0]) && !('sessionHash' in users[0]));
    assert.equal((await call('track-user/toggle-verification/' + chef, 'PATCH', { isVerified: true })).status, 200);
    assert.equal((await call("track-user/toggle-availability/" + chef, "PATCH", {})).status, 200);
    const path = 'track-user/' + chef + '/status';
    assert.equal((await call(path, 'PATCH', { status: 'deleted' })).status, 400);
    assert.equal((await call(path, 'PATCH', { status: 'suspended' })).status, 200);
    const saved = await User.collection.findOne({ _id: chef });
    assert.equal(saved.sessionHash, undefined);
    assert.equal(saved.status, 'suspended');
    assert.equal(saved.isVerified, true);
    assert.equal((await call(path, 'PATCH', { status: 'active' })).status, 200);
    assert.equal((await call('track-order?date=invalid')).status, 400);
    assert.equal((await call('expense-sheet/bad')).status, 400);
  });
  await t.test('Admin expense tax, approval, summary and deletion', async () => {
    const create = totalAmount => call('expense-sheet', 'POST', { expenseType: 'Other', totalAmount });
    assert.equal((await create(-20)).status, 400);
    const { expense } = await (await create(100)).json();
    const path = 'expense-sheet/' + expense._id;
    assert.equal((await call(path)).status, 200);
    const total = async () => (await (await call('expense-sheet/summary')).json()).summary.totalExpenseAmount;
    assert.equal(await total(), 0);
    assert.equal((await call(path, 'PUT', { expenseId: random() })).status, 400);
    assert.equal((await call(path, 'PUT', { totalAmount: 200 })).status, 200);
    const changed = await (await call(path, 'PUT', { tax: { rate: 5 } })).json();
    assert.equal(changed.expense.tax.amount, 10);
    assert.equal((await call(path + '/status', 'PATCH', { approvalStatus: 'Approved' })).status, 200);
    assert.equal(await total(), 200);
    assert.equal((await call(path, 'DELETE')).status, 200);
    assert.equal(await total(), 0);
  });
  await t.test('Activity separates completed orders from positive order ratings', async () => {
    const stats = async () => (await call('stats')).json();
    const before = await stats();
    assert.deepEqual(before.satisfaction, { total: 0, positive: 0 });
    const orders = backend('./models/Chef/OrderSchema').collection;
    const reviews = backend('./models/Chef/ReviewSchema').collection;
    const { insertedIds } = await orders.insertMany(
      ['Completed', 'Completed', 'Completed', 'Completed', 'Confirmed', 'Cancelled'].map(status => ({ status }))
    );
    await reviews.insertMany([3, 4, 5].map((rating, i) => ({ order: insertedIds[i], rating })));
    const after = await stats();
    assert.equal(after.completedOrders, before.completedOrders + 4);
    assert.deepEqual(after.satisfaction, { total: 3, positive: 2 });
    await reviews.deleteMany({ order: { $in: Object.values(insertedIds) } });
    await orders.deleteMany({ _id: { $in: Object.values(insertedIds) } });
  });
  await t.test('Revenue excludes unpaid, refunded and unfinished orders', async () => {
    const orders = backend('./models/Chef/OrderSchema').collection;
    const paid = { chef, orderDate: new Date(), status: 'Completed', total: 125, isPaid: true, paymentStatus: 'Completed' };
    const fixtures = await orders.insertMany([
      { ...paid }, { ...paid, isPaid: false }, { ...paid, paymentStatus: 'Refunded' }, { ...paid, status: 'Confirmed' }
    ]);
    const result = await (await call('expense-sheet/orders-summary')).json();
    assert.equal(result.summary.totalOrderAmount, 125);
    await orders.deleteMany({ _id: { $in: Object.values(fixtures.insertedIds) } });
  });
  await t.test('Admin training scheduling and completion guards', async () => {
    const Training = backend('./models/Chef/TrainingRequest');
    const item = await Training.create({ chef, chefEmail: 'chef@example.org', chefName: 'Test',
      trainingOptions: ['Food Hygiene and Safety'], preferredTimeSlot: 'Morning' });
    const change = async data => (await call('cheftraining/' + item.id, 'PUT', data)).status;
    assert.equal(await change({ status: 'completed' }), 409);
    assert.equal(await change({ status: 'approved' }), 400);
    assert.equal(await change({ status: 'approved', scheduledDate: new Date(Date.now() + 86400000) }), 200);
    assert.equal(await change({ status: 'completed' }), 409);
    await Training.updateOne({ _id: item.id }, { scheduledDate: new Date(0) });
    assert.equal(await change({ status: 'completed' }), 200);
    assert.ok((await Training.findById(item.id)).completionDate);
    assert.equal(await change({ status: 'rejected' }), 409);
  });
  await t.test('Support status, failed delivery, retry and dashboard counts', async () => {
    const Message = backend('./models/Admin/Message');
    const Complaint = backend('./models/Admin/Complaint');
    const Query = backend('./models/Comman/QueriesSchema');
    const message = await Message.create({ user: chef, message: '<b>Help</b>' });
    const complaint = await Complaint.create({ user: chef, complaint: 'Refund' });
    const query = await Query.create({ name: 'Tester', email: 'test@example.org', phone: '1234567890',
      subject: 'Demo', query: 'Support' });
    const stats = async () => (await call('stats')).json();
    assert.equal((await stats()).unansweredMessages, 1);
    const reply = async reply => (await call('complaints/messages/' + message.id + '/reply', 'POST', { reply })).status;
    assert.equal(await reply('  '), 400);
    assert.equal(await reply('Retry'), 502);
    assert.equal((await Message.findById(message.id)).isReply, false);
    offline = false;
    assert.equal(await reply('Sent'), 200);
    assert.match(outbox.at(-1).html, /&lt;b&gt;/);
    assert.equal(await reply('Duplicate'), 409);
    assert.equal((await Message.findById(message.id)).replyMessage, 'Sent');
    assert.equal((await call('complaints/' + complaint.id + '/status', 'PATCH', { status: 'Resolved' })).status, 200);
    assert.ok((await Complaint.findById(complaint.id)).isResolvedAndEmailed);
    assert.equal((await call('queries/' + query.id, 'PATCH', { status: 'Resolved' })).status, 200);
    assert.equal((await call('queries/send-email/' + query.id, 'POST', { adminResponse: 'Answered' })).status, 200);
    assert.equal((await Query.findById(query.id)).adminResponse, 'Answered');
    const counts = await stats();
    assert.deepEqual([counts.unansweredMessages, counts.openComplaints, counts.openEnquiries], [0, 0, 0]);
  });

  assert.equal((await Admin.collection.findOne({})).passkey, undefined);
  const dashboard = headers => request('dashboard', 'GET', undefined, headers);
  assert.equal((await dashboard({ ...first, origin: 'https://example.org' })).status, 403);
  assert.equal((await dashboard({ ...first, 'X-Admin-Request': '' })).status, 403);
  assert.deepEqual(Object.keys((await (await dashboard(first)).json()).admin).sort(), ['_id','email','name','role']);
  assert.equal((await request('track-user', 'GET', undefined, first)).status, 200);
  await t.test('admin cannot skip confirmation or reopen a completed order', async () => {
    const orders = mongoose.connection.db.collection('orders');
    const { insertedId } = await orders.insertOne({ status: 'Pending', timerExpiry: new Date(Date.now() + 60000) });
    const change = async status => (await request('track-order/update-status/' + insertedId, 'PATCH', { status }, first)).status;
    assert.equal(await change('Completed'), 404);
    assert.equal(await change('Expired'), 404);
    assert.equal(await change('Confirmed'), 200);
    assert.equal(await change('Completed'), 200);
    assert.equal(await change('Pending'), 400);
    assert.equal((await orders.findOne({ _id: insertedId })).status, 'Completed');
  });
  const next = await login();
  assert.equal((await dashboard(first)).status, 401);
  assert.equal((await request('logout', 'POST', {}, next)).status, 204);
  assert.equal((await dashboard(next)).status, 401);
  const expired = await login();
  await Admin.updateOne({}, { sessionExpires: new Date(0) });
  assert.equal((await dashboard(expired)).status, 401);
  for (let i = 0; i < 10; i++) {
    const result = await request('login', 'POST', {});
    if (result.status === 429) break;
    assert.equal(result.status, 401);
  }
  assert.equal((await request('login', 'POST', credentials)).status, 429);
});
