const { randomBytes } = require('node:crypto');
const path = require('node:path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const testPassword = process.env.test_pwd;
if (!testPassword || testPassword.trim().length < 4 || testPassword !== testPassword.trim()) {
  throw new Error('Set test_pwd in backend/.env to a test password with at least 4 characters and no surrounding whitespace.');
}

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Readable, Writable } = require('node:stream');
const User = require('../models/Comman/UserSchema');
const Admin = require('../models/Admin/AdminSchema');
const Expense = require('../models/Admin/ExpenseSchema');
const { signup } = require('../controllers/Comman/authController');
const Customer = require('../models/Customer/CustomerSchema');

for (const Model of [Admin, Customer]) {
  test(Model.modelName + ' hashes the password before insertion', async t => {
    t.mock.method(Model.collection, 'insertOne', async doc => ({ insertedId: doc._id }));
    const account = new Model({ name: 'Tester', email: 'test@example.com', password: testPassword });
    await account.save();
    assert.ok(account.password !== testPassword, 'Password must be hashed before insertion');
    assert.equal(await account.comparePassword(testPassword), true);
  });
}

test('expense validation generates an ID and computes tax', async () => {
  const expense = new Expense({ expenseType: 'Other', totalAmount: 100 });
  await expense.validate();
  assert.match(expense.expenseId, /^EXP-/);
  assert.equal(expense.tax.amount, 12);
});

test('signup keeps database errors private', async t => {
  t.mock.method(console, 'error', () => {});
  t.mock.method(User, 'findOne', async () => null);
  t.mock.method(Customer.prototype, 'save', async () => { throw new Error('private database details'); });
  const res = { status(code) { this.code = code; return this; }, json(body) { this.body = body; } };
  await signup({ body: { role: 'Customer' } }, res);
  assert.equal(res.code, 500);
  assert.deepEqual(res.body, { success: false, message: 'Server error' });
});

test('image uploads pass secure URLs to controllers', async t => {
  const storage = require('../middleware/upload').storage;
  const cloudinary = require('cloudinary').v2;
  t.mock.method(cloudinary.uploader, 'upload_stream', (options, callback) =>
    new Writable({
      write(chunk, encoding, next) { next(); },
      final(next) {
        callback(null, { public_id: 'id', secure_url: 'https://example.com/' + options.folder });
        next();
      }
    }));
  for (const fieldname of ['image', 'profileImage', 'qrCodeImage']) {
    const file = { fieldname, stream: Readable.from(['test']) };
    const info = await new Promise((resolve, reject) =>
      storage._handleFile({}, file, (err, data) => err ? reject(err) : resolve(data)));
    assert.equal(info.path, 'https://example.com/ChefConnect/' + (fieldname === 'qrCodeImage' ? 'QRs' : 'Profiles'));
  }
});

const { updateCustomerProfile } = require('../controllers/Customer/customerProfileController');

async function editProfile(t, body) {
  const customer = Customer.hydrate({
    _id: new (require('mongoose').Types.ObjectId)(), role: 'Customer',
    name: 'Old name', phone: '1234567890', address: 'Old address', password: randomBytes(32).toString('hex'),
    email: 'test@example.com', img: 'existing.jpg', resetPasswordOTP: randomBytes(8).toString('hex'),
  });
  t.mock.method(Customer, 'findById', async () => customer);
  const writes = [];
  t.mock.method(Customer.collection, 'updateOne', async (filter, update) => {
    writes.push(update);
    return { matchedCount: 1, modifiedCount: 1 };
  });
  const res = { code: 200, status(code) { this.code = code; return this; }, json(data) { this.data = data; } };
  await updateCustomerProfile({ user: customer, body }, res);
  return { res, writes };
}

test('customer edits name, clears optional fields and retains uploaded photo', async t => {
  const { res, writes } = await editProfile(t, {
    name: ' New name ', address: '', phone: '', loyaltyPoints: 999, img: 'stale.jpg',
  });
  assert.equal(res.code, 200);
  assert.equal(writes[0].$set.name, 'New name');
  assert.equal(writes[0].$set.address, '');
  assert.ok(Object.hasOwn(writes[0].$unset, 'phone'));
  assert.equal(res.data.customer.img, 'existing.jpg');
  assert.equal(res.data.customer.loyaltyPoints, 0);
  assert.equal('password' in res.data.customer, false);
  assert.equal('resetPasswordOTP' in res.data.customer, false);
});

for (const [field, value, hint] of [['phone', '123', /10-digit/], ['deliveryInstructions', 'x'.repeat(201), /200/]]) {
  test('customer receives corrective feedback for ' + field, async t => {
    const { res, writes } = await editProfile(t, { [field]: value });
    assert.equal(res.code, 400);
    assert.match(res.data.message, hint);
    assert.equal(writes.length, 0);
  });
}

test('reloading pending orders scopes expiry and lookup to the authenticated chef', async t => {
  const Order = require('../models/Chef/OrderSchema');
  const { getChefOrders } = require('../controllers/Chef/customerOrderController');
  const chef = new (require('mongoose').Types.ObjectId)();
  const expire = t.mock.method(Order, 'updateMany', async () => ({}));
  const find = t.mock.method(Order, 'find', () => ({
    populate() { return this; },
    sort() { return []; },
  }));
  await getChefOrders({ user: { _id: chef } }, {
    set(header, value) {
      assert.equal(header, 'Cache-Control');
      assert.equal(value, 'no-store');
      return this;
    },
    json(data) { assert.deepEqual(data.orders, []); },
  });
  assert.equal(expire.mock.calls[0].arguments[0].chef, chef);
  assert.equal(expire.mock.calls[0].arguments[1].status, 'Expired');
  assert.equal(find.mock.calls[0].arguments[0].chef, chef);
});
