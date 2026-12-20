const Chat = require('../models/Comman/chatSchema');
const User = require('../models/Comman/UserSchema');
const { Types } = require('mongoose');

const valid = id => typeof id === 'string' && /^[a-f0-9]{24}$/i.test(id);
const privatePair = (a, b) => ({ chatType: 'private', users: { $all: [a, b], $size: 2 } });
const handler = fn => async (req, res) => {
  try { await fn(req, res); }
  catch { res.status(500).json({ message: 'Chat unavailable. Please try again.' }); }
};

exports.getUsers = handler(async (req, res) => {
  res.json(await User.find({ _id: { $ne: req.user._id }, status: 'active' }).select('name role').sort({ name: 1 }));
});

// Adopt existing conversations in place. The unique key arbitrates concurrent first sends.
async function conversation(users) {
  const key = users.length ? users.map(String).sort().join(':') : 'global';
  const filter = users.length ? privatePair(...users) : { chatType: 'global' };
  const existing = await Chat.findOne(filter).sort({ lastMessage: -1 }).select('key');
  if (existing?.key === key) return existing._id;
  try {
    if (existing) {
      await Chat.updateOne({ _id: existing._id }, { key });
      return existing._id;
    }
    const chat = await Chat.create({ key, users, chatType: filter.chatType });
    return chat._id;
  } catch (err) {
    if (err.code !== 11000) throw err;
    return (await Chat.findOne({ key }).select('_id'))._id;
  }
}

const send = isGlobal => handler(async (req, res) => {
  const { recipientId, content, clientId } = req.body || {};
  if (typeof content !== 'string' || !content.trim() || content.length > 2000 ||
      (clientId !== undefined && (typeof clientId !== 'string' || !/^[\w-]{1,80}$/.test(clientId))))
    return res.status(400).json({ message: 'Enter a message of up to 2,000 characters.' });
  const sender = req.user._id;
  if (!isGlobal && (!valid(recipientId) || String(sender) === recipientId.toLowerCase()))
    return res.status(400).json({ message: 'Choose another user.' });
  const recipient = isGlobal ? null : await User.findOne({ _id: recipientId, status: 'active' }).select('_id');
  if (!isGlobal && !recipient) return res.status(404).json({ message: 'Recipient unavailable.' });
  const chatId = await conversation(isGlobal ? [] : [sender, recipient._id]);
  const timestamp = new Date();
  const entry = { _id: new Types.ObjectId(), sender, timestamp, content: content.trim(), read: isGlobal, clientId };
  const filter = { _id: chatId };
  if (clientId) filter.messages = { $not: { $elemMatch: { sender, clientId } } };
  const result = await Chat.updateOne(filter, { $push: { messages: entry }, $max: { lastMessage: timestamp } });
  if (!result.modifiedCount) return res.json({ success: true, duplicate: true, chatId });
  const message = { ...entry, chatId, sender: { _id: sender, name: req.user.name, role: req.user.role },
    recipient: recipient?._id };
  const event = JSON.stringify({ type: isGlobal ? 'NEW_GLOBAL_MESSAGE' : 'NEW_PRIVATE_MESSAGE', message });
  const connections = req.app.locals.connections;
  if (isGlobal) connections.forEach(group => group.send(event));
  else for (const id of [sender, recipient._id]) connections.get(String(id))?.send(event);
  res.status(201).json({ success: true, chatId, message });
});

exports.sendPrivateMessage = send(false);
exports.sendGlobalMessage = send(true);

exports.getPrivateMessages = handler(async (req, res) => {
  const peer = req.params.userId;
  if (!valid(peer) || peer.toLowerCase() === String(req.user._id)) return res.sendStatus(400);
  const chat = await Chat.findOne(privatePair(req.user._id, peer)).sort({ lastMessage: -1 })
    .populate('messages.sender', 'name role');
  res.json({ chatId: chat?._id, messages: chat?.messages || [] });
});

exports.markRead = handler(async (req, res) => {
  const { chatId } = req.params;
  const { ids } = req.body || {};
  if (!valid(chatId) || !Array.isArray(ids) || !ids.length || ids.length > 200 || !ids.every(valid))
    return res.sendStatus(400);
  const reader = new Types.ObjectId(req.user._id);
  const filter = { _id: chatId, chatType: 'private', users: { $all: [reader], $size: 2 } };
  const chat = await Chat.findOne(filter).select('users');
  if (!chat) return res.sendStatus(404);
  const result = await Chat.updateOne(filter, { $set: { 'messages.$[m].read': true } }, {
    arrayFilters: [{ 'm.sender': { $ne: reader }, 'm.read': false, 'm._id': { $in: ids.map(id => new Types.ObjectId(id)) } }]
  });
  if (result.modifiedCount) {
    const event = JSON.stringify({ type: 'CHAT_READ', chatId, reader });
    for (const id of chat.users) req.app.locals.connections.get(String(id))?.send(event);
  }
  res.sendStatus(204);
});

exports.getUserPrivateChats = handler(async (req, res) => {
  const id = String(req.user._id);
  const chats = await Chat.find({ chatType: 'private', users: { $all: [id], $size: 2 } })
    .populate('users', 'name role').sort({ lastMessage: -1 });
  res.json(chats.flatMap(chat => {
    const user = chat.users.find(u => String(u._id) !== id);
    if (!user) return [];
    return [{ chatId: chat._id, user, lastMessage: chat.messages.at(-1),
      unreadCount: chat.messages.filter(m => !m.read && String(m.sender) !== id).length }];
  }));
});

exports.getGlobalMessages = handler(async (req, res) => {
  const page = Number(req.query.page ?? 0);
  const limit = Number(req.query.limit ?? 50);
  if (!Number.isSafeInteger(page) || page < 0 || !Number.isInteger(limit) || limit < 1 || limit > 100)
    return res.sendStatus(400);
  const chat = await Chat.findOne({ chatType: 'global' }).sort({ lastMessage: -1 });
  const end = Math.max(0, (chat?.messages.length || 0) - page * limit);
  const start = Math.max(0, end - limit);
  const messages = await Chat.populate(chat?.messages.slice(start, end).reverse() || [],
    { path: 'sender', select: 'name role' });
  res.json({ chatId: chat?._id, messages, hasMore: start > 0 });
});
