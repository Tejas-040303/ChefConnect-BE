// Shares the transactional booking fixture, including verified identities and simulated travel.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');

module.exports = async function collaborations(t, { base, call, act, buyer, cook, partnerToken, other, chef,
  partner, mongoose, monday, payload, create, solo }) {
  const root = '/chef/collaborations';
  const visits = '/customer/team-visits';
  const Group = mongoose.model('ChefCollaboration');
  const Professional = mongoose.model('Professional');
  const account = String(partner._id);
  const send = (token, action, revision, status = 200, target = account) =>
    call(root + '/' + id + '/' + action, token, { revision, chef: target }, status, 'POST');
  const state = async token => (await call(root, token)).teams.find(g => g.id === id);
  const list = async () => (await call(visits, buyer)).teams;
  const previous = process.env.CHEF_COLLABORATIONS;
  t.after(() => {
    if (previous === undefined) delete process.env.CHEF_COLLABORATIONS;
    else process.env.CHEF_COLLABORATIONS = previous;
  });
  assert.equal((await call(root, cook)).mode, 'off');
  await call(root, cook, { name: 'Chef Collective' }, 404, 'POST');
  process.env.CHEF_COLLABORATIONS = 'manage';
  await call(root, buyer, null, 403);
  await call(root, other, { name: 'Unavailable' }, 403, 'POST');
  const { id } = await call(root, cook, { name: 'Chef Collective' }, 201, 'POST');
  await call(root, cook, { name: 'Chef Collective' }, 409, 'POST');
  const matches = await call(root + '/chefs?q=TeamP', cook);
  assert.equal(matches[0].id, account);
  assert.doesNotMatch(JSON.stringify(matches), /email|reference|location|schedule|phone|professional/i);
  await send(cook, 'invite', 0, 409, chef._id);
  await send(cook, 'invite', 0);
  await send(cook, 'invite', 1, 409);
  await send(other, 'accept', 1, 404);
  assert.equal(await state(other), undefined);
  assert.equal((await state(partnerToken)).invited, true);
  await send(partnerToken, 'publish', 1, 403);
  await send(partnerToken, 'decline', 1);
  await send(cook, 'invite', 2);
  await send(cook, 'revoke', 3);
  await send(partnerToken, 'accept', 3, 404);
  await send(cook, 'invite', 4);
  await Group.updateOne({ _id: id }, { 'invites.0.expires': new Date(0) });
  assert.equal(await state(partnerToken), undefined);
  await send(partnerToken, 'accept', 5, 409);
  await send(cook, 'invite', 5);
  await t.test('simultaneous invitation responses admit a chef only once', async () => {
    const accept = () => fetch(base + root + '/' + id + '/accept', { method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + partnerToken },
      body: JSON.stringify({ revision: 6 }) });
    const responses = await Promise.all([accept(), accept()]);
    assert.deepEqual(responses.map(r => r.status).sort(), [200, 409]);
    assert.equal((await state(cook)).members.length, 2);
  });
  await send(partnerToken, 'remove', 7, 403, chef._id);
  await send(cook, 'publish', 7, 409);
  assert.deepEqual(await list(), []);
  process.env.CHEF_COLLABORATIONS = 'enforce';
  await t.test('publication requires a saved operating base with travel limits for each member', async () => {
    const Location = mongoose.model('PrivateLocation');
    const saved = await Location.findById(partner._id).lean();
    await Location.updateOne({ _id: partner._id }, { $unset: { 'location.travel': 1 } });
    try {
      assert.match((await state(cook)).issue, /travel limits/);
      await send(cook, 'publish', 7, 409);
    } finally {
      await Location.updateOne({ _id: partner._id }, { $set: { 'location.travel': saved.location.travel } });
    }
  });
  await send(cook, 'publish', 7);
  const [offer] = await list();
  assert.equal(offer.name, 'Chef Collective');
  assert.equal(offer.slots.length, 1);
  assert.doesNotMatch(JSON.stringify(offer), new RegExp(account + '|' + chef._id + '|email|address|professional'));
  const date = new Date(+monday + 287 * 86400000).toISOString().slice(0,10);
  const book = (roster, key = randomUUID(), day = date) => fetch(base + visits, { method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + buyer, 'Idempotency-Key': key },
    body: JSON.stringify({ ...payload, roster, date: day }) });

  await t.test('stale listings, suspended professionals and forged rosters cannot reserve', async () => {
    assert.equal((await book(offer.roster, randomUUID(), '2030-99-99')).status, 400);
    await send(cook, 'pause', 7, 409);
    await send(cook, 'pause', 8);
    assert.equal((await book(offer.roster)).status, 409);
    await send(cook, 'publish', 9);
    assert.equal((await book(offer.roster)).status, 409);
    const [fresh] = await list();
    await Professional.updateOne({ primary: partner._id }, { suspended: true });
    try {
      assert.deepEqual(await list(), []);
      assert.equal((await book(fresh.roster)).status, 409);
    } finally {
      await Professional.updateOne({ primary: partner._id }, { suspended: false });
    }
    assert.equal((await book(payload.roster)).status, 404);
  });

  await t.test('membership changes preserve exact reservations, replay, consent and calendar protection', async () => {
    const [fresh] = await list();
    const key = randomUUID();
    const result = await book(fresh.roster, key);
    assert.equal(result.status, 201, await result.clone().text());
    const hold = await result.json();
    assert.equal(hold.teamName, 'Chef Collective');
    assert.equal(hold.address, undefined);
    await send(partnerToken, 'leave', 10);
    assert.deepEqual(await list(), []);
    assert.equal((await book(fresh.roster)).status, 409);
    assert.equal((await (await book(fresh.roster, key)).json()).id, hold.id);
    await create({ ...solo, selectedDate: date }, 409);
    await send(cook, 'invite', 11);
    await send(partnerToken, 'accept', 12);
    await send(cook, 'remove', 13);
    assert.equal((await state(cook)).members.length, 1);
    await send(cook, 'archive', 14);
    assert.equal(await state(cook), undefined);
    process.env.CHEF_COLLABORATIONS = 'off';
    assert.equal((await act(hold, 'accept', cook)).status, 'Pending');
    await act(hold, 'accept', other, 409);
    assert.equal((await act(hold, 'accept', partnerToken)).status, 'Confirmed');
    assert.ok((await call(visits, buyer)).visits.find(v => v.id === hold.id).address);
  });
};
