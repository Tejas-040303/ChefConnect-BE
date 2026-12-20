const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const { MongoMemoryServer } = require('mongodb-memory-server-core');
const backend = require('node:module').createRequire(require.resolve('../backend/package.json'));
const mongoose = backend('mongoose');
const WebSocket = backend('ws');
const password = () => randomBytes(15).toString('hex') + 'Aa!';

test('chat privacy, delivery and reconnect', async t => {
  const mongo = await MongoMemoryServer.create({ binary: { version: '7.0.24' } });
  backend('dotenv').config = () => ({ parsed: {} });
  backend('nodemailer').createTransport = () => ({
    async sendMail() { return {}; },
  });
  Object.assign(process.env, {
    NODE_ENV: 'test', PORT: '0', CHEF_BIND_HOST: '127.0.0.1',
    MONGO_CONN: mongo.getUri(), MONGO_DB_NAME: 'chat_test',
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
  const customerSession = await expect(post('signup', customer), 201);
  const chefSession = await expect(post('signup', chef), 201);
  const buyer = customerSession.jwtToken;
  const cook = chefSession.jwtToken;
  const other = (await expect(post('signup', { ...customer, email: 'third@example.test' }), 201)).jwtToken;
  const peer = chefSession.user.id;
  const me = customerSession.user.id;
  const chat = '/api/chat';
  const send = (clientId, content = 'Hello') => request(chat + '/private/message', buyer, { recipientId: peer, content, clientId });
  const list = token => expect(request(chat + '/private-chats', token), 200);
  const history = (token, partner) => expect(request(chat + '/private/' + partner, token), 200);
  const read = (token, chatId, ids) => request(chat + '/read/' + chatId, token, { ids }, 'PUT');
  const open = async token => {
    const ws = new WebSocket('ws://' + host);
    const events = [];
    ws.on('message', raw => events.push(JSON.parse(raw)));
    await once(ws, 'open');
    ws.send(JSON.stringify({ type: 'AUTH', token }));
    await once(ws, 'message', { signal: AbortSignal.timeout(3000) });
    assert.equal(events[0].type, 'READY');
    return { ws, events };
  };
  const wait = async (socket, type) => {
    const signal = AbortSignal.timeout(4000);
    while (!socket.events.some(e => e.type === type)) await once(socket.ws, 'message', { signal });
    return socket.events.find(e => e.type === type);
  };
  const tabs = await Promise.all([open(buyer), open(cook), open(cook), open(other)]);
  const [sender, chefTab, extra, outsider] = tabs;
  t.after(() => tabs.forEach(tab => tab.ws.terminate()));
  let chatId, id;
  await t.test('reject invalid messages, self conversations and missing recipients', async () => {
    for (const content of [' ', {}, 'a'.repeat(2001)]) await expect(send('bad', content), 400);
    await expect(request(chat + '/private/message', buyer, { recipientId: me, content: 'self' }), 400);
    await expect(request(chat + '/private/message', buyer, { recipientId: new mongoose.Types.ObjectId(), content: 'missing' }), 404);
    await expect(request(chat + '/private/' + me, buyer), 400);
    await expect(request(chat + '/private-chats'), 401);
  });
  await t.test('simultaneous first sends and retries persist once and reach both recipient tabs', async () => {
    const statuses = await Promise.all([send('one'), send('one'), send('two')]);
    assert.deepEqual(statuses.map(r => r.status).sort(), [200, 201, 201]);
    await Promise.all([sender, chefTab, extra].map(tab => wait(tab, 'NEW_PRIVATE_MESSAGE')));
    // A pong follows any messages queued before the send requests completed.
    await Promise.all([chefTab, extra].map(async ({ ws }) => {
      const pong = once(ws, 'pong', { signal: AbortSignal.timeout(4000) });
      ws.ping();
      await pong;
    }));
    const chats = await list(cook);
    assert.equal(chats.length, 1);
    assert.equal(chats[0].unreadCount, 2);
    chatId = chats[0].chatId;
    const saved = await history(cook, me);
    id = saved.messages[0]._id;
    assert.equal(saved.messages.length, 2);
    for (const tab of [chefTab, extra]) {
      const events = tab.events.filter(e => e.type === 'NEW_PRIVATE_MESSAGE');
      assert.equal(events.length, 2);
      assert.ok(events.some(e => e.message._id === id));
    }
  });
  await t.test('only participants can see messages, acknowledge incoming IDs or send typing events', async () => {
    assert.deepEqual(await list(other), []);
    assert.deepEqual((await history(other, peer)).messages, []);
    await expect(read(other, chatId, [id]), 404);
    await expect(read(buyer, chatId, [id]), 204);
    assert.equal((await list(cook))[0].unreadCount, 2);
    await expect(read(cook, chatId, [id]), 204);
    await wait(sender, 'CHAT_READ');
    assert.equal((await list(cook))[0].unreadCount, 1);
    const typing = JSON.stringify({ type: 'CHAT_TYPING', chatId, recipientId: peer });
    outsider.ws.send(typing);
    sender.ws.send(typing);
    assert.equal((await wait(chefTab, 'CHAT_TYPING')).userId, me);
    assert.equal(outsider.events.length, 1);
  });
  await t.test('closing a tab preserves delivery and offline messages survive reconnect', async () => {
    extra.ws.close();
    await once(extra.ws, 'close');
    await expect(send('three', 'Still here'), 201);
    chefTab.ws.close();
    await once(chefTab.ws, 'close');
    assert.ok(chefTab.events.some(e => e.message?.content === 'Still here'));
    await expect(send('four', 'Offline'), 201);
    tabs.push(await open(cook));
    const saved = await history(cook, me);
    assert.equal(saved.messages.at(-1).content, 'Offline');
    await expect(request(chat + '/private/message', cook, { recipientId: me, content: 'Reply' }), 201);
    await expect(read(cook, chatId, saved.messages.map(m => m._id)), 204);
    assert.equal((await list(cook))[0].unreadCount, 0);
    assert.equal((await list(buyer))[0].unreadCount, 1);
  });
  await t.test('community messages remain separate and pagination is bounded', async () => {
    await expect(request(chat + '/global/message', buyer, { content: 'Community' }), 201);
    await wait(outsider, 'NEW_GLOBAL_MESSAGE');
    const page = await expect(request(chat + '/global', other), 200);
    assert.deepEqual(page.messages.map(m => m.content), ['Community']);
    await expect(request(chat + '/global?limit=999', buyer), 400);
  });
});
