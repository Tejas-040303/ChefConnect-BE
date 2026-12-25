import { useState } from 'react';
import { Modal, Button } from '../../../ui';
import PublicForm from '../PublicForm';

export default function Review() {
  const [open, setOpen] = useState(false);
  return <div className="cc-shell cc-feedback">
    <span>Have you used ChefConnect?</span>
    <Button variant="secondary" onClick={() => setOpen(true)}>Leave a review</Button>
    <Modal open={open} onClose={() => setOpen(false)} title="Review ChefConnect"><PublicForm review /></Modal>
  </div>;
}
