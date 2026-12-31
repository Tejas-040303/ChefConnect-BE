import DietaryRequirements, { needsReview } from './DietaryRequirements';
import { useState } from 'react';
import { Clock, Inbox } from 'lucide-react';
import { useOrders } from '../../contexts/OrderContext';
import { Button, Card, Heading, Notice } from '../../ui';

function Request({ order }) {
  const { handleAccept, handleReject, calculateTimeLeft } = useOrders();
  const [acknowledged, setAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function respond(action) {
    setBusy(true);
    setError(false);
    const success = await action(order._id, acknowledged);
    setError(!success);
    setBusy(false);
  }
  const slot = order.selectedTimeSlot;
  return <Card as="article" className="cc-stack">
    <div className="kitchen-row">
      <Heading as="h3">{order.customer?.name || order.customerName || 'Customer'}</Heading>
      <span className="kitchen-timer"><Clock size={16} /> {calculateTimeLeft(order.timerExpiry)} left</span>
    </div>
    {order.occurrence && <p>Weekly visit {order.occurrence.position} of {order.occurrence.count}{order.capacity?.timeZone && ' · ' + order.capacity.timeZone}</p>}
    <p>{order.selectedDate && new Date(order.selectedDate).toLocaleDateString('en-IN', { dateStyle: 'medium', timeZone: 'UTC' })}
      {slot && ' · ' + slot.startTime + ' – ' + slot.endTime}
      {!order.occurrence && order.capacity?.timeZone && ' · ' + order.capacity.timeZone} · {order.numberOfPeople} guests</p>
    <p>{order.dishes.map(d => (d.dish?.name || 'Dish') + ' × ' + d.quantity).join(', ')}</p>
    <strong>₹{Number(order.total).toLocaleString('en-IN')}</strong>
    <DietaryRequirements order={order} checked={acknowledged} onChange={setAcknowledged} />
    {error && <Notice tone="danger">Couldn’t update this request. Check your orders before retrying.</Notice>}
    <div className="kitchen-actions">
      <Button variant="secondary" disabled={busy} onClick={() => respond(handleReject)}>Reject</Button>
      <Button disabled={busy || (needsReview(order) && !acknowledged)} onClick={() => respond(handleAccept)}>Accept Order</Button>
    </div>
  </Card>;
}

export default function Requests({ compact = false }) {
  const { orders, isConnected, loadState } = useOrders();
  const queue = [...orders].sort((a, b) => Date.parse(a.timerExpiry) - Date.parse(b.timerExpiry));
  return <div className="cc-stack">
    {!compact && <Heading as="h1">Pending orders</Heading>}
    {!isConnected && <Notice>Reconnecting to live orders…</Notice>}
    {loadState === 'failed' && <Notice tone="danger">Couldn’t refresh requests. Reload to try again.</Notice>}
    {loadState === 'loading' && !queue.length && <Notice>Loading requests…</Notice>}
    {loadState === 'ready' && !queue.length && <Card className="kitchen-empty">
      <Inbox size={36} /><Heading as="h3">No pending orders</Heading>
      <p>New requests will appear here with the time left to respond.</p>
    </Card>}
    {(compact ? queue.slice(0, 3) : queue).map(order => <Request key={order._id} order={order} />)}
  </div>;
}
