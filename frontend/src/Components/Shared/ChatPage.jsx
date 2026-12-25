import { useState } from 'react';
import ChatContainer from '../Chat/ChatContainer';
import UserSelector from '../Chat/UserSelector';
import { Button, Heading, Modal } from '../../ui';

export default function ChatPage() {
  const [choosing, setChoosing] = useState(false);
  const close = () => setChoosing(false);
  return <section className="buyer-chat">
    <div className="buyer-chat-title">
      <Heading as="h1">Community</Heading>
      <Button onClick={() => setChoosing(true)}>New Conversation</Button>
    </div>
    <ChatContainer />
    <Modal title="New conversation" open={choosing} onClose={close}>
      <UserSelector onClose={close} />
    </Modal>
  </section>;
}
