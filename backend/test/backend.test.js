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
    const account = new Model({ name: 'Tester', email: 'test@example.com', password: 'Test123!', passkey: 'test' });
    await account.save();
    assert.notEqual(account.password, 'Test123!');
    assert.equal(await account.comparePassword('Test123!'), true);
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
