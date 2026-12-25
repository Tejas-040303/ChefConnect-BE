import { apiOrigin } from '../apiOrigin';
import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { useAuth } from './AuthContext';
import { live } from './WebSocketService';

const ChatContext = createContext();
export const useChat = () => useContext(ChatContext);
const api = apiOrigin + '/api/chat';

export function ChatProvider({ children }) {
  const { token, user } = useAuth();
  const [privateChats, setChats] = useState([]);
  const [active, select] = useState(null);
  const [messages, setMessages] = useState([]);
  const [globalMessages, setGlobal] = useState([]);
  const [typingUsers, setTyping] = useState({});
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);
  const sequence = useRef(0);
  const current = useRef(null);
  const request = useRef(0);
  const pending = useRef(new Map());
  const peer = active?.userId;
  const chatId = privateChats.find(c => c.user._id === peer)?.chatId;
  const activeChat = active && { ...active, chatId };

  const clearActiveChat = useCallback(() => {
    current.current = null;
    select(null);
    setMessages([]);
    setError('');
  }, []);
  const open = next => {
    current.current = next;
    setMessages([]);
    setError('');
    select(next);
  };
  const fetchPrivateChats = useCallback(async () => {
    const n = ++sequence.current;
    try {
      const { data } = await axios.get(api + '/private-chats');
      if (sequence.current === n) setChats(data);
    } catch { setError('Could not refresh conversations.'); }
  }, []);
  const fetchGlobalMessages = useCallback(async (page = 0) => {
    try {
      const { data } = await axios.get(api + '/global?page=' + page);
      setGlobal(prev => {
        const unique = new Map([...prev, ...data.messages].map(m => [m._id, m]));
        return Array.from(unique.values()).filter(m => m.sender)
          .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
      });
      return data.hasMore;
    } catch { setError('Could not refresh community messages.'); return true; }
  }, []);

  const refresh = useCallback(async () => {
    const selected = current.current;
    if (!selected) return;
    if (selected.type === 'global') return fetchGlobalMessages();
    const version = ++request.current;
    try {
      const { data } = await axios.get(api + '/private/' + selected.userId);
      if (selected !== current.current || version !== request.current) return;
      setMessages(data.messages);
      setError('');
      const ids = data.messages.filter(m => !m.read && m.sender?._id !== user._id).map(m => m._id);
      while (ids.length && !document.hidden && selected === current.current) {
        await axios.put(api + '/read/' + data.chatId, { ids: ids.splice(0, 200) });
      }
      await fetchPrivateChats();
    } catch { setError('Could not refresh messages. Reopen this chat to retry.'); }
  }, [fetchGlobalMessages, fetchPrivateChats, user]);

  useEffect(() => {
    if (!token) return;
    let timer;
    function sync() {
      fetchPrivateChats();
      refresh();
    }
    const unsubscribe = live.addListener(data => {
      if (data.type === 'CONNECT') { setConnected(true); sync(); }
      if (data.type === 'DISCONNECT') setConnected(false);
      const selected = current.current;
      if (data.type === 'NEW_PRIVATE_MESSAGE') {
        const m = data.message;
        const other = m.sender._id === user._id ? m.recipient : m.sender._id;
        if (selected?.userId === other) refresh();
        else fetchPrivateChats();
      }
      if (data.type === 'CHAT_READ') {
        fetchPrivateChats();
        if (data.reader !== user._id && selected?.userId === data.reader) refresh();
      }
      if (data.type === 'NEW_GLOBAL_MESSAGE' && selected?.type === 'global') fetchGlobalMessages();
      if (data.type === 'CHAT_TYPING' && selected?.userId === data.userId) {
        setTyping({ [data.chatId]: data });
        clearTimeout(timer);
        timer = setTimeout(() => setTyping({}), 3000);
      }
    });
    live.connect(token);
    const visible = () => { if (!document.hidden) sync(); };
    document.addEventListener('visibilitychange', visible);
    return () => {
      unsubscribe();
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', visible);
      live.disconnect();
    };
  }, [token, user, refresh, fetchPrivateChats, fetchGlobalMessages]);

  useEffect(() => { if (active) refresh(); }, [active, refresh]);

  async function send(recipientId, content) {
    const key = recipientId || 'global';
    const last = pending.current.get(key);
    const clientId = last?.content === content ? last.clientId : crypto.randomUUID();
    pending.current.set(key, { clientId, content });
    try {
      await axios.post(api + (recipientId ? '/private/message' : '/global/message'), { recipientId, content, clientId });
      pending.current.delete(key);
      setError('');
      await refresh();
    } catch (err) {
      setError(err.response?.data?.message || 'Send failed. Retry your message.');
      throw err;
    }
  }

  const unreadCounts = Object.fromEntries(privateChats.map(c => [c.user._id, c.unreadCount]));
  return <ChatContext.Provider value={{
    privateChats, globalMessages, activeChat, activeChatMessages: messages, error, connected,
    typingUsers, unreadCounts, totalUnreadCount: privateChats.reduce((n, c) => n + c.unreadCount, 0),
    setActivePrivateChat: (userId, partner) => open({ type: 'private', userId, partner }),
    setActiveGlobalChat: () => open({ type: 'global' }), clearActiveChat,
    sendPrivateMessage: send, sendGlobalMessage: content => send(null, content),
    sendTypingIndicator: (recipientId, id) => live.send({ type: 'CHAT_TYPING', recipientId, chatId: id }),
    fetchGlobalMessages, fetchPrivateChats, authInitialized: Boolean(token)
  }}>{children}</ChatContext.Provider>;
}
export default ChatContext;
