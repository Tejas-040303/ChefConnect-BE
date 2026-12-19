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
      ['dashboard'], ['track-user'], ['track-order'], ['expense-sheet/orders-summary'],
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
