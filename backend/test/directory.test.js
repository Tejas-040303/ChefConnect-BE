const test = require('node:test');
const assert = require('node:assert/strict');
const Chef = require('../models/Chef/ChefSchema');
const Customer = require('../models/Customer/CustomerSchema');
const Order = require('../models/Chef/OrderSchema');
const identity = require('../services/professionals');
const { getRecommendedChefs } = require('../controllers/Customer/recommendationController');

function query(rows) {
  return {
    select() { return this; }, sort() { return this; }, limit() { return this; },
    maxTimeMS() { return this; }, async lean() { return rows; },
  };
}

test('directory uses paid history, eligible chefs and only public recommendation fields', async t => {
  const filters = [];
  const orders = [
    [{ customer: 'me', chef: 'a' }],
    [{ customer: 'peer', chef: 'a' }],
    [{ customer: 'peer', chef: 'a' }, { customer: 'peer', chef: 'b' }],
  ];
  t.mock.method(identity, 'discoveryFilter', async () => ({ _id: { $in: ['a', 'b'] } }));
  t.mock.method(Customer, 'findById', () => query({ specialtiesPreferences: ['Indian'] }));
  t.mock.method(Order, 'find', filter => { filters.push(filter); return query(orders.shift()); });
  let criteria;
  t.mock.method(Chef, 'find', filter => {
    criteria = filter;
    return query([{ _id: 'a', specialties: ['Indian'], averageRating: 5 },
      { _id: 'b', specialties: [], phone: 'private', address: 'private' }]);
  });
  const res = { status(code) { this.code = code; return this; }, json(data) { return data; } };
  const list = await getRecommendedChefs({ user: { _id: 'me' } }, res);
  assert.equal(res.code, 200);
  assert.deepEqual(list.map(c => c._id), ['b', 'a']);
  assert.equal(JSON.stringify(list).includes('private'), false);
  assert.deepEqual(criteria, { _id: { $in: ['a', 'b'] }, isVerified: true, isAvailable: true, status: 'active' });
  assert.equal(filters.length, 3);
  for (const filter of filters) {
    assert.equal(filter.status, 'Completed');
    assert.equal(filter.isPaid, true);
    assert.equal(filter.paymentStatus, 'Completed');
  }
});

test('directory falls back when history fails and hides database errors', async t => {
  t.mock.method(identity, 'discoveryFilter', async () => ({}));
  t.mock.method(Customer, 'findById', () => query({}));
  t.mock.method(Order, 'find', () => { throw Error('internal failure'); });
  let fail = false;
  t.mock.method(Chef, 'find', () => {
    if (fail) throw Error('private database detail');
    return query([{ _id: 'c', specialties: [] }]);
  });
  const res = { status(code) { this.code = code; return this; }, json(data) { return data; } };
  const request = { user: { _id: 'me' } };
  const list = await getRecommendedChefs(request, res);
  assert.equal(list[0]._id, 'c');
  fail = true;
  const error = await getRecommendedChefs(request, res);
  assert.equal(res.code, 500);
  assert.equal(JSON.stringify(error).includes('private'), false);
});
