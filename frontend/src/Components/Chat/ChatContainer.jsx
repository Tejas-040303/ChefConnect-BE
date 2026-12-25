import React, { useEffect } from 'react';
import { useChat } from '../../contexts/ChatContext';
import ChatList from './ChatList';
import PrivateChat from './PrivateChat';
import GlobalChat from './GlobalChat';

export default function ChatContainer() {
  const { activeChat, clearActiveChat, connected, error, totalUnreadCount } = useChat();
  useEffect(() => clearActiveChat, [clearActiveChat]);
  return <div className="chat-container bg-white/40 rounded-lg shadow-md w-full max-w-3xl mx-auto">
    <p role="status">{connected ? 'Connected' : 'Reconnecting…'} · {totalUnreadCount} unread</p>
    {error && <p role="alert">{error}</p>}
    {activeChat?.type === 'private' ? <PrivateChat key={activeChat.userId} onBack={clearActiveChat} /> :
      activeChat?.type === 'global' ? <GlobalChat onBack={clearActiveChat} /> :
        <ChatList />}
  </div>;
}
