const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const { MongoMemoryReplSet } = require('mongodb-memory-server-core');
const backend = require('node:module').createRequire(require.resolve('../backend/package.json'));
const mongoose = backend('mongoose');
const password = () => randomBytes(15).toString('hex') + 'Aa!';
const { Writable } = require('node:stream');

test('profile API with transactional MongoDB and simulated Cloudinary', async t => {
  const mongo = await MongoMemoryReplSet.create({ binary: { version: '7.0.24' }, replSet: { count: 1 } });
  const deleted = [];
  let asset = 0;
  backend('dotenv').config = () => ({ parsed: {} });
  const cloud = backend('cloudinary').v2.uploader;
  t.mock.method(cloud, 'destroy', async id => deleted.push(id));
  t.mock.method(cloud, 'upload_stream', (options, callback) => new Writable({
    write(chunk, enc, done) { done(); },
    final(done) {
      const id = options.folder + '/' + ++asset;
      callback(null, { public_id: id, secure_url: 'https://images.example/' + id });
      done();
    },
  }));
  Object.assign(process.env, {
    NODE_ENV: 'test', PORT: '0', CHEF_BIND_HOST: '127.0.0.1',
    MONGO_CONN: mongo.getUri(), MONGO_DB_NAME: 'profile_test', JWT_SECRET: randomBytes(48).toString('hex'),
  });
  const server = backend('./app');
  t.after(async () => {
    server.close();
    await mongoose.disconnect();
    await mongo.stop();
  });
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const customer = '/customer/customerprofile/me';
  const chef = '/chef/chefhprofile/me';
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
  const upload = (key, type = 'image/png') => {
    const form = new FormData();
    form.append(key, new Blob(['fixture'], { type }), 'image.png');
    return form;
  };

  await t.test('customer fields, optional clearing and protected attributes', async () => {
    await call(customer, cook, { name: 'Wrong role' }, 403);
    for (const body of [{ phone: 'abc' }, { address: 'a'.repeat(301) }, { address: {} },
      { specialtiesPreferences: ['Mexican', 'Thai', 'Indian', 'French'] },
      { specialtiesPreferences: ['French', 'French'] }, { preference: 'invalid' }]) {
      await call(customer, buyer, body, 400);
    }
    const { customer: result } = await call(customer, buyer, {
      name: ' Buyer One ', phone: '9876543210', address: 'Mumbai', preference: 'Vegan',
      loyaltyPoints: 500, role: 'Chef', email: 'other@example.test', img: 'fake',
    });
    assert.equal(result.name, 'Buyer One');
    assert.equal(result.role, 'Customer');
    assert.equal(result.email, 'buyer@example.test');
    assert.equal(result.loyaltyPoints, 0);
    assert.equal(result.img, '');
    await call(customer, buyer, { phone: '', address: '' });
    const saved = (await call(customer, buyer)).customer;
    assert.equal(saved.address, '');
    assert.equal(saved.phone, undefined);
    assert.equal(saved.preference, 'Vegan');
  });

  await t.test('upload, failed save, replacement and removal preserve the right assets', async () => {
    await call(customer, buyer, upload('image', 'text/plain'), 400);
    const first = (await call(customer, buyer, upload('image'))).customer;
    assert.ok(!('imgPublicId' in first));
    const invalid = upload('image');
    invalid.append('phone', '1');
    await call(customer, buyer, invalid, 400);
    assert.deepEqual(deleted, ['ChefConnect/Profiles/2']);
    assert.equal((await call(customer, buyer)).customer.img, first.img);
    await call(customer, buyer, upload('image'));
    assert.equal(deleted.at(-1), 'ChefConnect/Profiles/1');
    await call(customer, buyer, { removeImage: true });
    assert.equal(deleted.at(-1), 'ChefConnect/Profiles/3');
    const photo = upload('profileImage');
    photo.append('qrCodeImage', new Blob(['qr'], { type: 'image/png' }), 'qr.png');
    const result = (await call(chef, cook, photo)).chef;
    assert.ok(result.profileImage && result.qrCodeImage);
    assert.ok(!('profileImagePublicId' in result));
    await call(chef, cook, { removeProfileImage: true, removeQRCodeImage: true });
    assert.equal((await call(chef, cook)).chef.profileImage, '');
    assert.equal(deleted.length, 5);
  });

  const slot = { startTime: '09:00', endTime: '11:00', maxOrders: 3 };
  const day = { day: 'Monday', isWorking: true, slots: [slot] };
  await t.test('schedule, cuisines, phone and availability validation', async () => {
    await call(chef, buyer, { name: 'Wrong role' }, 403);
    for (const body of [{ schedule: [day, day] }, { schedule: [{ ...day, slots: [] }] },
      { schedule: [{ ...day, slots: [slot, slot] }] }, { schedule: 'invalid' },
      { specialties: ['unknown'] }, { phone: '1' }, { paymentPhoneNumber: '1' },
      { minimumOrder: -1 }, { isAvailable: 'not-a-boolean' }]) await call(chef, cook, body, 400);
    for (const change of [{ maxOrders: 0 }, { maxOrders: 1.5 }, { startTime: '12:00' }]) {
      await call(chef, cook, { schedule: [{ ...day, slots: [{ ...slot, ...change }] }] }, 400);
    }
  });

  await t.test('multipart shift conflicts on both forms leave saved hours unchanged', async () => {
    const morning = { startTime: '09:00', endTime: '12:00', maxOrders: 5 };
    const overlap = { startTime: '11:00', endTime: '13:00', maxOrders: 3 };
    const afternoon = { startTime: '15:00', endTime: '17:00', maxOrders: 5 };
    for (const path of [setup, chef]) {
      const submit = (slots, status) => {
        const body = new FormData();
        body.append('schedule', JSON.stringify([{ ...day, slots }]));
        return call(path, cook, body, status, path === setup ? 'POST' : 'PATCH');
      };
      const ok = path === setup ? 201 : 200;
      await submit([morning], ok);
      const error = await submit([overlap, morning], 400);
      assert.match(error.message, /overlap on Monday/);
      const saved = (await call(chef, cook)).chef.schedule[0].slots;
      assert.equal(saved.length, 1);
      assert.equal(saved[0].endTime, '12:00');
      await submit([morning, afternoon], ok);
      assert.equal((await call(chef, cook)).chef.schedule[0].slots.length, 2);
    }
  });

  await t.test('menu ownership, all-or-nothing edits and reloading zero values', async () => {
    const dish = { name: 'Curry', category: 'Veges', subCategory: 'Paneer', price: 200 };
    const { chef: created } = await call(setup, cook, {
      schedule: [day], isAvailable: true, dishes: [dish], phone: '9876543210',
      specialties: ['Indian'], experience: 4, email: 'other@example.test', isVerified: true,
    }, 201, 'POST');
    assert.equal(created.isVerified, false);
    assert.equal(created.email, 'cook@example.test');
    const id = created.dishes[0]._id;
    await call(chef, other, { dishes: [{ _id: id, price: 10 }] }, 404);
    for (const invalid of [{ price: -1 }, { subCategory: 'Cake' }, { name: ' ' }]) {
      await call(chef, cook, { bio: 'Discard', dishes: [{ _id: id, price: 50 }, { ...dish, ...invalid }] }, 400);
    }
    const saved = (await call(chef, cook)).chef;
    assert.equal(saved.dishes[0].price, 200);
    assert.notEqual(saved.bio, 'Discard');
    await call(chef, cook, { experience: 0, phone: '', isAvailable: false, dishes: [{ _id: id, price: 150 }] });
    const updated = (await call(setup, cook)).chef;
    assert.equal(updated.experience, 0);
    assert.equal(updated.phone, undefined);
    assert.equal(updated.isAvailable, false);
    assert.equal(updated.dishes[0].price, 150);
    await call(chef, cook, { dishes: [] });
    assert.deepEqual((await call(chef, cook)).chef.dishes, []);
    assert.deepEqual(await call('/chef/dishes', cook), []);
    await call('/chef/dishes', cook, { ...dish, price: 0 }, 400, 'POST');
    const added = await call('/chef/dishes', cook, dish, 201, 'POST');
    assert.equal((await call(chef, cook)).chef.dishes[0]._id, added.dish._id);
    assert.equal((await call('/chef/dishes', cook)).length, 1);
  });
});
