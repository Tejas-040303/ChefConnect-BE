import { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { password as prompt } from '@inquirer/prompts';
import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { parseEnv } from 'node:util';
import { fork, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { existsSync, readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import seed from './demo-data.cjs';

const backend = createRequire(new URL('../backend/package.json', import.meta.url));
const db = backend('mongoose');
const express = backend('express');
const envPath = fileURLToPath(new URL('../backend/.env', import.meta.url));
const verify = process.argv.includes('--check');
const teams = process.argv.includes('--teams');
const secret = verify ? randomBytes(24).toString('hex') :
  process.env.test_pwd || (existsSync(envPath) && parseEnv(readFileSync(envPath, 'utf8')).test_pwd) ||
  await prompt({ message: 'Choose a temporary demo password (8–72 bytes, test use only)', mask: '*' });
if (!verify && (secret.length < 8 || Buffer.byteLength(secret) > 72 || secret.trim() !== secret))
  throw Error('Use a test-only password with at least 8 characters and at most 72 bytes, without outer spaces.');
let mongo, web, api, build;
try {
  console.log('Starting disposable local MongoDB and generating demo accounts…');
  mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 }, binary: { version: '7.0.24' } });
  const uri = mongo.getUri('chefconnect_demo');
  await db.connect(uri);
  const data = await seed(secret);
  const app = express();
  web = app.listen(0, '127.0.0.1');
  await once(web, 'listening');
  const origin = 'http://127.0.0.1:' + web.address().port;
  api = fork(fileURLToPath(new URL('./api.cjs', import.meta.url)), [], {
    env: { ...Object.fromEntries(['PATH','SystemRoot','TEMP','TMP'].map(k => [k, process.env[k]])),
      NODE_ENV: 'test', CHEF_DEMO: 'true', FRONTEND_URL: origin, CHEF_BIND_HOST: '127.0.0.1', PORT: '0',
      ...(teams && { BOOKING_TRAVEL: 'enforce', CHEF_COLLABORATIONS: 'enforce' }),
      PROFESSIONAL_IDENTITY: 'enforce', CAPACITY_MODE: 'enforce', VISIT_BALANCING: 'true',
      DISCOVERY_PREVIEW: 'true', VISIT_RANKING: 'true', MONGO_CONN: uri, MONGO_DB_NAME: 'chefconnect_demo',
      JWT_SECRET: randomBytes(48).toString('hex') },
    silent: true,
  });
  api.stdout.resume();
  api.stderr.resume();
  const stopped = once(api, 'exit');
  const [port] = await Promise.race([once(api, 'message', { signal: AbortSignal.timeout(30000) }),
    stopped.then(() => { throw Error('Demo API stopped before startup'); })]);
  assert.ok(Number.isInteger(port) && port > 0);
  const base = 'http://127.0.0.1:' + port;
  const post = async (path, body, jwt, status = 200) => {
    const response = await fetch(base + path, { method: 'POST', body: JSON.stringify(body),
      headers: { origin, 'Content-Type': 'application/json', 'X-Admin-Request': '1',
        ...(jwt && { Authorization: 'Bearer ' + jwt }) } });
    assert.equal(response.status, status, path + ' returned ' + response.status);
    return response.json();
  };
  const login = (role, suffix = '01') => post('/comman/auth/login', { role, email: role.toLowerCase() + suffix + '@example.test', password: secret });
  if (teams) {
    // Seed only this temporary server through its normal invitation and consent endpoints.
    const root = '/chef/collaborations';
    const chefId = async suffix => String((await db.model('Chef').findOne({ email: 'chef' + suffix + '@example.test' }))._id);
    for (const [name, leader, partner] of [['Sunday Kitchen', '01', '02'], ['Spice Table', '03', '04']]) {
      const lead = (await login('Chef', leader)).jwtToken;
      const member = (await login('Chef', partner)).jwtToken;
      const { id } = await post(root, { name }, lead, 201);
      const change = (action, revision, token, chef) => post(root + '/' + id + '/' + action, { revision, chef }, token);
      await change('invite', 0, lead, await chefId(partner));
      await change('accept', 1, member);
      await change('publish', 2, lead);
      if (leader === '01') await change('invite', 3, lead, await chefId('05'));
    }
  }
  if (verify) {
    assert.equal(await db.model('Chef').countDocuments(), 15);
    assert.equal(await db.model('Customer').countDocuments(), 45);
    assert.equal(await db.model('Dish').countDocuments(), 45);
    assert.equal(await db.model('PrivateLocation').countDocuments(), 60);
    assert.equal(await db.model('Chat').countDocuments(), 13);
    for (const name of ['Expense','Complaint','TrainingRequest','Message','Query','userReviewSchema'])
      assert.equal(await db.model(name).countDocuments(), 6, name);

    await post('/admin/login', { email: 'admin@example.test', password: secret });
    assert.ok((await login('Chef')).jwtToken);
    const token = (await login('Customer')).jwtToken;
    if (teams) {
      const get = async (path, jwt) => {
        const response = await fetch(base + path, { headers: { origin, Authorization: 'Bearer ' + jwt } });
        assert.equal(response.status, 200);
        return response.json();
      };
      const { teams: listings } = await get('/customer/team-visits', token);
      assert.deepEqual(listings.map(t => t.name).sort(), ['Spice Table', 'Sunday Kitchen']);
      assert.ok(listings.every(t => t.names.length === 2 && t.slots.length));
      const inbox = await get('/chef/collaborations', (await login('Chef', '05')).jwtToken);
      assert.ok(inbox.teams.some(t => t.invited && t.name === 'Sunday Kitchen'));
      console.log('PASS — two published teams and one private invitation.');
    }
    const ids = [];
    let after;
    do {
      const page = await post('/customer/discovery', { date: data.date, start: '09:00', guests: 2, hours: 2, after }, token);
      assert.equal(page.code, 'checked');
      ids.push(...page.ids);
      after = page.next;
      assert.ok(ids.length <= 13);
    } while (after);
    assert.equal(new Set(ids).size, 13);
    const { measure } = await import('./discovery-performance.mjs');
    await measure(post, login, data.date);
    // Synthetic index keys only, confined to this check's disposable replica set.
    const pool = db.model('Chef').collection;
    await db.model('Chef').init();
    const day = new Date(data.date).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
    const shift = { day, isWorking: true, slots: [{ startTime: '11:00', endTime: '14:00', maxOrders: 1 }] };
    await pool.insertMany(Array.from({ length: 5001 }, (_, i) => ({
      email: 'pool' + i + '@example.test', role: 'Chef', status: 'active', isVerified: true,
      isAvailable: true, schedule: [shift],
    })));
    const large = { date: data.date, start: '11:00', guests: 2, hours: 2 };
    assert.deepEqual(await post('/customer/discovery', large, token, 503), { code: 'discovery_unavailable' });
    await pool.deleteOne({ email: 'pool5000@example.test' });
    const limit = await post('/customer/discovery', large, token);
    assert.equal(limit.code, 'checked');
    assert.ok(limit.next);
    assert.deepEqual(limit.ids, []);
    console.log('PASS — 5,001 profiles rejected, 5,000 paginated, no unverified matches.');
    const orders = await db.model('Order').find().lean();
    assert.equal(orders.length, 90);
    const reviews = await db.model('Review').find().lean();
    assert.equal(reviews.length, data.reviews);
    for (const row of reviews) {
      const order = orders.find(o => o._id.equals(row.order));
      assert.ok(order.isPaid && order.status === 'Completed' && order.receipt.amount === order.total &&
        order.customer.equals(row.customer) && order.chef.equals(row.chef));
    }
    console.log('PASS — three logins, 13 eligible chefs, 90 orders and ' + reviews.length + ' linked reviews.');
  } else {
    build = mkdtempSync(join(tmpdir(), 'chefconnect-demo-'));
    const { test_pwd, ...buildEnv } = process.env;
    const result = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js','build','--outDir',build],
      { cwd: fileURLToPath(new URL('../frontend/', import.meta.url)), stdio: 'inherit',
        env: { ...buildEnv, VITE_API_ORIGIN: base } });
    if (result.status !== 0) throw Error('Demo frontend build failed');
    app.use(express.static(build));
    app.get('*', (req, res) => res.sendFile(join(build, 'index.html')));
    console.log('\nChefConnect demo ' + origin + '/login\nCustomer customer01@example.test\nChef chef01@example.test');
    if (teams) console.log('Teams enabled. Sunday Kitchen uses chef01 and chef02. Sign in as chef05@example.test to respond to an invitation.');
    console.log('Admin ' + origin + '/admin-login   admin@example.test');
    console.log('Check visits on ' + data.date + ' at 09:00 IST for 2 guests and 2 hours.');
    console.log('Ctrl+C ends this demo and discards its data.');
    await Promise.race([once(process, 'SIGINT'), once(process, 'SIGTERM'), stopped]);
  }
} finally {
  web?.close();
  if (api?.connected) api.disconnect();
  await db.disconnect();
  await mongo?.stop();
  if (build) rmSync(build, { recursive: true, force: true });
}
