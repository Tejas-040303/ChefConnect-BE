// One-time additive import for the existing development app. Never reads a production target.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { parseEnv } from 'node:util';
import assert from 'node:assert/strict';
import { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import seed from './demo-data.cjs';

const mongoose = createRequire(new URL('../backend/package.json', import.meta.url))('mongoose');
const name = 'chef_connect_dev';
const batch = 'chefconnect-demo-v1';
const models = ['User', 'Dish', 'Order', 'Review', 'PrivateLocation', 'Professional',
  'IdentityReview', 'IdentityDecision', 'Chat', 'TrainingRequest', 'Expense',
  'Complaint', 'Message', 'Query', 'userReviewSchema'];

async function fixtures() {
  const entries = [];
  for (const model of models) {
    const source = mongoose.model(model).collection;
    const rows = await source.find({}).toArray();
    assert.ok(rows.length);
    // Synthetic approvals must never be attributed to an existing administrator.
    if (model === 'IdentityDecision') for (const row of rows) {
      delete row.actor;
      row.reason = 'demo-import';
    }
    entries.push({ model, collection: source.name, rows });
  }
  return entries;
}

async function apply(target, entries) {
  if (target.databaseName !== name) throw Error('Wrong database');
  const ledger = target.collection('demo_imports');
  const users = target.collection('users');
  const people = entries.find(item => item.model === 'User').rows;
  assert.equal(people.length, 60);
  assert.ok(people.every(row => /^(chef|customer)\d{2}@example\.test$/.test(row.email)));
  const session = target.client.startSession();
  try {
    return await session.withTransaction(async () => {
      if (await ledger.findOne({ _id: batch }, { session })) return false;
      if (await users.findOne({ $or: [
        { email: { $in: people.map(row => row.email) } },
        { phone: { $in: people.map(row => row.phone) } },
      ] }, { session })) throw Error('Fixture conflict');
      const ids = {};
      for (const { model, collection, rows } of entries) {
        const destination = target.collection(collection);
        const keepGlobal = model === 'Chat' &&
          await destination.findOne({ $or: [{ chatType: 'global' }, { key: 'global' }] }, { session });
        const docs = keepGlobal ? rows.filter(row => row.chatType !== 'global') : rows;
        await destination.insertMany(docs, { session });
        ids[collection] = docs.map(row => row._id);
      }
      await ledger.insertOne({ _id: batch, createdAt: new Date(), ids }, { session });
      return true;
    }, { writeConcern: { w: 'majority' }, readConcern: { level: 'snapshot' } });
  } finally {
    await session.endSession();
  }
}

async function check(target, entries) {
  const users = target.collection('users');
  const original = [
    { role: 'Customer', status: 'active', email: 'prior@example.test' },
    { role: 'Chef', status: 'active', email: 'priorchef@example.test' },
  ];
  await users.insertMany(original);
  await target.collection('chats').insertOne({ key: 'global', chatType: 'global', messages: [] });
  await target.collection('admins').insertOne({ name: 'Original' });
  // Force a failure after the users were inserted to verify atomic rollback.
  const dish = entries.find(item => item.model === 'Dish').rows[0];
  await target.collection('dishes').insertOne({ _id: dish._id });
  await assert.rejects(apply(target, entries), { code: 11000 });
  assert.equal(await users.countDocuments(), 2);
  assert.equal(await target.collection('demo_imports').countDocuments(), 0);
  await target.collection('dishes').deleteOne({ _id: dish._id });
  assert.equal(await apply(target, entries), true);
  assert.equal(await apply(target, entries), false);
  for (const row of original) assert.deepEqual(await users.findOne({ _id: row._id }), row);
  assert.equal(await target.collection('admins').countDocuments(), 1);
  assert.equal(await target.collection('chats').countDocuments({ chatType: 'global' }), 1);
  assert.equal(await users.countDocuments({ role: 'Chef', status: 'active' }), 16);
  assert.equal(await users.countDocuments({ role: 'Customer', status: 'active' }), 46);
  const ledger = await target.collection('demo_imports').findOne({ _id: batch });
  assert.equal(ledger.ids.users.length, 60);
  assert.equal(ledger.ids.orders.length, 90);
  assert.equal(ledger.ids.chats.length, 12);
  console.log('PASS — rollback, repeat import, original records, 16 chefs and 46 customers.');
}

async function run() {
  const args = process.argv.slice(2);
  if (args.length !== 1 || !['--check', '--apply'].includes(args[0]))
    throw Error('Use --check or --apply');
  const verify = args[0] === '--check';
  let mongo, client;
  try {
    let password = randomBytes(24).toString('hex');
    if (!verify) {
      const env = parseEnv(readFileSync(new URL('../backend/.env', import.meta.url), 'utf8'));
      if (env.MONGO_DB_NAME !== name || !env.MONGO_CONN ||
          [process.env.NODE_ENV, env.NODE_ENV].some(v => v && v !== 'development'))
        throw Error('Check backend/.env development settings');
      password = env.test_pwd;
      if (!password || password.length < 8 || Buffer.byteLength(password) > 72 || password.trim() !== password)
        throw Error('Set a dedicated test_pwd of at least 8 characters and at most 72 bytes in backend/.env');
      client = new mongoose.mongo.MongoClient(env.MONGO_CONN, { dbName: name, serverSelectionTimeoutMS: 10000 });
      await client.connect();
      if (await client.db(name).collection('demo_imports').findOne({ _id: batch })) {
        console.log('Demo records already imported. No changes.');
        return;
      }
    }
    mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 }, binary: { version: '7.0.24' } });
    await mongoose.connect(mongo.getUri('chefconnect_demo'));
    const data = await seed(password);
    const entries = await fixtures();
    if (verify) return await check(mongoose.connection.getClient().db(name), entries);
    const target = client.db(name);
    const inserted = await apply(target, entries);
    console.log(inserted ? 'Imported 15 chefs, 45 customers and linked records into chef_connect_dev.' : 'Already imported.');
    console.log('Use your existing admin. Try a visit on ' + data.date + ' at 09:00 IST.');
  } finally {
    await client?.close();
    await mongoose.disconnect();
    await mongo?.stop();
  }
}

run().catch(error => {
  if (process.argv.includes('--check')) { console.error(error); process.exitCode = 1; return; }
  const message = error.code === 11000 || error.message === 'Fixture conflict'
    ? 'Conflicting demo records. No existing records were replaced.'
    : error.message.startsWith('Set a dedicated') || error.message.startsWith('Use --') ? error.message
    : 'Check backend/.env, development mode, chef_connect_dev access and transaction support.';
  console.error('Demo import failed.', message, error.name, error.code || '');
  process.exitCode = 1;
});
