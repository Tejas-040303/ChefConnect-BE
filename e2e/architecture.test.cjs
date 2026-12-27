// Architecture rehearsal only. No app connection, environment file or real records.
const test = require('node:test');
const assert = require('node:assert/strict');
const { MongoMemoryReplSet } = require('mongodb-memory-server-core');
const mongoose = require('node:module').createRequire(require.resolve('../backend/package.json'))('mongoose');

const fits = (ready, travel, buffer, target) =>
  [ready, travel, buffer, target].every(n => Number.isSafeInteger(n) && n >= 0) &&
  ready + travel + buffer <= target;

test('Inbound and onward travel both constrain the offer', () => {
  const available = (start, next) => fits(705, 40, 15, start) && fits(840, 45, 10, next);
  assert.equal(available(750, 900), false);
  assert.equal(available(765, 870), false);
  assert.equal(available(765, 900), true);
  assert.equal(fits(705, null, 15, 765), false);
});

test('Changed address requires consent and a safe, reachable assignment', () => {
  function revise(original, { online, road, safe, customer, chef }) {
    if (!online || !road || !safe) return { original, offer: false, dispatch: true };
    return customer && chef ? { replacement: true } : { original, offer: false };
  }
  const ok = { online: true, road: true, safe: true, chef: true, customer: true };
  for (const key of ['online', 'road', 'safe', 'chef', 'customer']) {
    const result = revise('A', { ...ok, [key]: false });
    assert.equal(result.original, 'A');
    assert.equal(result.offer, false);
    if (!['chef','customer'].includes(key)) assert.equal(result.dispatch, true);
  }
  assert.equal(revise('A', ok).replacement, true);
});

test('Disposable replica set rehearsal', async t => {
  const mongo = await MongoMemoryReplSet.create({ binary: { version: '7.0.24' }, replSet: { count: 1 } });
  const client = new mongoose.mongo.MongoClient(mongo.getUri());
  t.after(async () => { await client.close(); await mongo.stop(); });
  await client.connect();
  const db = client.db('architecture_fixture');
  const calendars = db.collection('calendars');
  const blocks = db.collection('blocks');
  await blocks.createIndex({ person: 1, start: 1, end: 1 });
  await calendars.insertMany(['P','Q'].map(_id => ({ _id, version: 0 })));
  const links = new Map([['solo','P'], ['second','P'], ['relative','Q']]);
  function hold(account, start, end) {
    const person = links.get(account);
    if (!person || end <= start) return false;
    return client.withSession(session => session.withTransaction(async () => {
      const lock = await calendars.updateOne({ _id: person }, { $inc: { version: 1 } }, { session });
      assert.equal(lock.matchedCount, 1);
      if (await blocks.findOne({ person, start: { $lt: end }, end: { $gt: start } }, { session })) return false;
      await blocks.insertOne({ person, start, end }, { session });
      return true;
    }));
  }
  await t.test('Two customers race at 10:00 and 10:15 across linked profiles', async () => {
    const results = await Promise.all([hold('solo', 600, 660), hold('second', 615, 675)]);
    assert.equal(results.filter(Boolean).length, 1);
    assert.equal(await blocks.countDocuments(), 1);
    assert.equal(await hold('second', 630, 645), false);
    assert.equal(await hold('relative', 630, 645), true);
    assert.equal(await hold('solo', 675, 690), true);
  });
  await t.test('Restartable projection, quarantine and rollback preserve source and later writes', async () => {
    const old = db.collection('legacy');
    const shadow = db.collection('projection');
    const sample = [
      { _id: 'a', total: 710.25, region: 'IN', receipt: { number: 'r1' } },
      { _id: 'b', total: 20.001, region: 'IN' },
      { _id: 'c', total: 100 }
    ];
    await old.insertMany(sample);
    async function copy() {
      for await (const row of old.find()) {
        const amount = Math.round(row.total * 100);
        const valid = row.region === 'IN' && Number.isSafeInteger(amount) && amount >= 0 && amount / 100 === row.total;
        const data = valid ? { minor: amount, currency: 'INR' } : { review: true };
        await shadow.replaceOne({ _id: row._id }, { ...data, run: 'v1' }, { upsert: true });
      }
    }
    await copy();
    await copy();
    assert.equal(await shadow.countDocuments(), 3);
    assert.equal(await shadow.countDocuments({ review: true }), 2);
    assert.equal((await shadow.findOne({ _id: 'a' })).minor, 71025);
    await shadow.insertOne({ _id: 'new', run: 'v2' });
    await shadow.deleteMany({ run: 'v1' }); // Only disposable test data.
    assert.equal((await shadow.findOne())._id, 'new');
    assert.deepEqual(await old.find().sort({ _id: 1 }).toArray(), sample);
  });
});
