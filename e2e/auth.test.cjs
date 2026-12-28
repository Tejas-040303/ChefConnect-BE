const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const { MongoMemoryServer } = require('mongodb-memory-server-core');
const backend = require('node:module').createRequire(require.resolve('../backend/package.json'));
const mongoose = backend('mongoose');
const WebSocket = backend('ws');
const password = () => randomBytes(15).toString('hex') + 'Aa!';

test('customer and chef access on the running API', async t => {
  const mongo = await MongoMemoryServer.create({ binary: { version: '7.0.24' } });
  const inbox = [];
  backend('dotenv').config = () => ({ parsed: {} });
  backend('nodemailer').createTransport = () => ({
    async sendMail(mail) { inbox.push(mail.html); },
  });
  Object.assign(process.env, {
    PRIVATE_LOCATIONS: 'true', PHOTON_SEARCH_URL: '',
    MARKETPLACE_PREVIEW: 'true',
    MARKETPLACE_REGIONS: JSON.stringify([{ region: 'fixture', services: ['home_visit'] }]),
    NODE_ENV: 'test', FRONTEND_URL: 'http://localhost:3000', PORT: '0', CHEF_BIND_HOST: '127.0.0.1',
    MONGO_CONN: mongo.getUri(), MONGO_DB_NAME: 'auth_test',
    JWT_SECRET: randomBytes(48).toString('hex'),
  });
  const server = backend('./app');
  t.after(async () => {
    server.close();
    await mongoose.disconnect();
    await mongo.stop();
  });
  await once(server, 'listening');
  const host = '127.0.0.1:' + server.address().port;
  await t.test('HTTP and WebSocket origins, cache policy and production settings', async () => {
    const config = backend('./config/security');
    const prod = { NODE_ENV: 'production', JWT_SECRET: process.env.JWT_SECRET, FRONTEND_URL: 'https://app.example.org' };
    assert.equal(config(prod).origin, prod.FRONTEND_URL);
    assert.throws(() => config({ ...prod, JWT_SECRET: '' }));
    assert.throws(() => config({ ...prod, FRONTEND_URL: 'http://app.example.org' }));
    const health = origin => fetch('http://' + host + '/health', { headers: { origin } });
    assert.equal((await health('https://example.org')).status, 403);
    const response = await health(process.env.FRONTEND_URL);
    assert.equal(response.headers.get('access-control-allow-origin'), process.env.FRONTEND_URL);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('x-powered-by'), null);
    const socket = new WebSocket('ws://' + host, { origin: 'https://example.org' });
    await assert.rejects(once(socket, 'open'), /403/);
  });
  const users = mongoose.connection.db.collection('users');
  const auth = '/comman/auth/';
  const request = (path, token, body, method = body ? 'POST' : 'GET') =>
    fetch('http://' + host + path, {
      method, body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', ...(token && { Authorization: 'Bearer ' + token }) },
    });
  const post = (path, body) => request(auth + path, null, body);
  const expect = async (pending, status) => {
    const response = await pending;
    assert.equal(response.status, status, new URL(response.url).pathname + ' returned ' + response.status);
    if (status < 300 && status !== 204) return response.json();
  };
  const customer = { name: 'Test Customer', email: 'buyer@example.test', role: 'Customer', password: password() };
  const chef = { name: 'Test Chef', email: 'chef@example.test', role: 'Chef', location: 'Mumbai', password: password() };
  const profile = '/customer/customerprofile/me';
  const kitchen = '/chef/chefprofile/profile';
  const customerSession = await expect(post('signup', customer), 201);
  const chefSession = await expect(post('signup', chef), 201);
  const buyer = customerSession.jwtToken;
  const cook = chefSession.jwtToken;

  await t.test('customer marketplace preview validates region and never opens bookings', async () => {
    const path = '/api/v2/services?region=fixture';
    await expect(request(path), 401);
    await expect(request(path, cook), 403);
    await expect(request('/api/v2/services', buyer), 400);
    await expect(request(path + '&region=other', buyer), 400);
    await expect(request('/api/v2/services?region=unknown', buyer), 404);
    const result = await expect(request(path + '&bookingEnabled=true', buyer), 200);
    assert.equal(result.preview, true);
    assert.equal(result.bookingEnabled, false);
    assert.deepEqual(result.services.map(s => s.id), ['home_visit']);
    assert.deepEqual(result.services[0].ingredientSources, ['customer', 'chef']);
  });

  await t.test('private locations require consent, isolate owners and reject stale writes', async () => {
    const path = '/customer/locations';
    const data = { revision: 0, source: 'manual', confirmed: true,
      address: '北口', country: '日本', latitude: 35.6, longitude: 139.7, entrance: 'Gate B' };
    await expect(request(path), 401);
    await expect(request(path, cook), 403);
    await expect(request(path + '/search', buyer, { query: 'Tokyo' }, 'POST'), 503);
    for (const change of [{ confirmed: false }, { longitude: 181 }, { latitude: '35' },
      { latitude: null }, { owner: 'other' }, { source: 'device' }, { address: ' ' }]) {
      await expect(request(path, buyer, { ...data, ...change }, 'PUT'), 400);
    }
    const saved = await expect(request(path, buyer, data, 'PUT'), 200);
    assert.deepEqual(saved.location.point.coordinates, [139.7, 35.6]);
    assert.equal(saved.location.address, '北口');
    assert.equal(saved.revision, 1);
    const other = await expect(post('signup', { ...customer, email: 'another@example.test' }), 201);
    assert.equal((await expect(request(path, other.jwtToken), 200)).location, null);
    await expect(request(path, other.jwtToken, { revision: 1 }, 'DELETE'), 409);
    const chefPath = '/chef/locations';
    const chefBase = await expect(request(chefPath, cook, { ...data, source: 'device',
      latitude: -33.9, longitude: -70.7, country: 'Chile', accuracyMeters: 18 }, 'PUT'), 200);
    assert.equal(chefBase.location.purpose, 'operating_base');
    const race = await Promise.all([0, 1].map(latitude => request(path, buyer, { ...data, revision: 1, latitude }, 'PUT')));
    assert.deepEqual(race.map(r => r.status).sort(), [200, 409]);
    const cleared = await expect(request(path, buyer, { revision: 2 }, 'DELETE'), 200);
    assert.equal(cleared.location, null);
    assert.equal(cleared.revision, 3);
    await expect(request(path, buyer, data, 'PUT'), 409);
    assert.equal((await expect(request(chefPath, cook), 200)).location.country, 'Chile');
  });

  await t.test('role boundaries, active profiles and private fields', async () => {
    await expect(post('signup', { ...customer, role: 'Admin' }), 400);
    await expect(post('login', { ...customer, role: 'Chef' }), 401);
    await expect(request(profile), 401);
    await expect(request(kitchen, buyer), 403);
    await expect(request(profile, cook), 403);
    await expect(request('/chef/training/request', buyer, {}), 403);
    await expect(request('/customer/cheforder', cook, {}), 403);
    await expect(request('/customer/payment/verify_payment', buyer, {}), 403);
    await expect(request('/customer/cheforder/123/payment', buyer, { isPaid: true }, 'PUT'), 403);
    await expect(request(kitchen, cook), 200);
    await expect(request(profile, buyer), 200);
    const me = await expect(request(auth + 'me', buyer), 200);
    assert.equal(me.role, 'Customer');
    assert.ok(!('password' in me || 'sessionHash' in me));
    const orders = mongoose.connection.db.collection('orders');
    const { insertedId } = await orders.insertOne({ chef: new mongoose.Types.ObjectId(), status: 'Pending' });
    for (const action of ['accept', 'reject']) {
      await expect(request('/chef/customerorder/' + action + '/' + insertedId, cook, {}, 'PUT'), 404);
    }
    assert.equal((await orders.findOne({ _id: insertedId })).status, 'Pending');
  });

  await t.test('logout revokes HTTP and WebSocket access', async () => {
    const socket = new WebSocket('ws://' + host);
    await once(socket, 'open');
    socket.send(JSON.stringify({ type: 'AUTH', token: cook }));
    const { sockets } = backend('./middleware/validate');
    for (let i = 0; i < 50 && !sockets.size; i++) await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal([...sockets][0]?.userId, chefSession.user.id);
    const closed = once(socket, 'close', { signal: AbortSignal.timeout(3000) });
    await expect(request(auth + 'logout', cook, {}), 204);
    await closed;
    await expect(request(kitchen, cook), 401);
    const again = await expect(post('login', chef), 200);
    const filter = { email: chef.email };
    await users.updateOne(filter, { $set: { status: 'suspended' } });
    await expect(request(kitchen, again.jwtToken), 401);
    await expect(post('login', chef), 401);
  });

  await t.test('one-time OTP, email link and password change revoke previous sessions', async () => {
    const login = async () => (await expect(post('login', customer), 200)).jwtToken;
    const current = await login();
    await expect(request(profile, buyer), 401);
    const { email, role } = customer;
    const recovery = () => expect(post('forgot-password', { email, role }), 200);
    const link = () => inbox.at(-1).match(/reset-password\/([a-f0-9]{64})/)[1];
    const otp = () => inbox.at(-1).match(/\b\d{6}\b/)[0];
    await recovery();
    const code = otp();
    const original = link();
    const account = await users.findOne({ email });
    assert.ok(account.resetPasswordOTP !== code && account.resetPasswordToken !== original);
    const me = await expect(request(auth + 'me', current), 200);
    assert.ok(!Object.keys(me).some(k => k.startsWith('reset')));
    const { tempToken } = await expect(post('verify-otp', { email, otp: code }), 200);
    await expect(post('verify-otp', { email, otp: code }), 400);
    await expect(request(profile, tempToken), 401);
    const reset = token => post('reset-password', { token, password: customer.password });
    customer.password = password();
    await expect(reset(current), 400);
    await expect(reset(original), 400);
    await expect(reset(tempToken), 200);
    await expect(reset(tempToken), 400);
    await expect(request(profile, current), 401);
    const next = await login();
    await recovery();
    customer.password = password();
    await expect(reset(link()), 200);
    await expect(reset(link()), 400);
    await expect(request(profile, next), 401);
    const latest = await login();
    const newPassword = password();
    await expect(request('/customer/settings/password', latest, {
      currentPassword: customer.password, newPassword,
    }, 'PATCH'), 200);
    await expect(request(profile, latest), 401);
    customer.password = newPassword;
    await login();
    await recovery();
    for (let i = 0; i < 5; i++) await expect(post('verify-otp', { email, otp: '000000' }), 400);
    await expect(post('verify-otp', { email, otp: otp() }), 400);
    await users.updateOne({ email }, { $set: { resetPasswordExpires: new Date(0) } });
    await expect(reset(link()), 400);
  });

  await t.test('expired sessions, deleted accounts and login throttling', async () => {
    const { jwtToken } = await expect(post('login', customer), 200);
    const { verifySession } = backend('./middleware/validate');
    const future = Date.now() + 25 * 3600000;
    const clock = t.mock.method(Date, 'now', () => future);
    try {
      assert.equal(await verifySession(jwtToken), null);
    } finally {
      clock.mock.restore();
    }
    await expect(request('/customer/settings/delete-request', jwtToken, {}), 200);
    await expect(request(profile, jwtToken), 401);
    await expect(post('login', customer), 401);
    for (let i = 0; i < 10; i++) {
      const response = await post('login', {});
      if (response.status === 429) break;
      assert.equal(response.status, 400);
    }
    await expect(post('login', customer), 429);
  });
});
