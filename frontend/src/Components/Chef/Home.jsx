import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays, Clock, Utensils } from 'lucide-react';
import axios from 'axios';
import { apiOrigin } from '../../apiOrigin';
import { useOrders } from '../../contexts/OrderContext';
import { Button, Card, Heading, Notice } from '../../ui';
import Requests from './DashBoard';

export default function Home() {
  const [appealing, setAppealing] = useState(false);
  const [appealError, setAppealError] = useState(false);
  const [profile, setProfile] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, retry] = useState(0);
  const { orders } = useOrders();
  useEffect(() => {
    const controller = new AbortController();
    setFailed(false);
    axios.get(apiOrigin + '/chef/chefhprofile/me', { signal: controller.signal })
      .then(({ data }) => setProfile(data.chef))
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [attempt]);

  const timeZone = profile?.bookingTimeZone;
  const today = new Date();
  const weekday = timeZone && today.toLocaleDateString('en-IN', { weekday: 'long', timeZone });
  const shift = profile?.schedule?.find(item => item.day === weekday);
  const dishCount = profile?.dishes?.length || 0;
  const slots = shift?.isWorking ? [...shift.slots].sort((a, b) => a.startTime.localeCompare(b.startTime)) : [];

  return <div className="kitchen-home">
    <section className="kitchen-intro">
      <div>
        <p className="cc-kicker">Chef workspace</p>
        <Heading as="h1">Your kitchen today</Heading>
        {timeZone && <p>{weekday}, {today.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', timeZone })} · {timeZone}</p>}
      </div>
      <Link className="cc-button" to="/chef/order">Current orders <ArrowRight size={18} /></Link>
    </section>
    {profile?.identity && <Notice>
      Professional identity · {profile.identity.state}
      {profile.identity.appealed ? ' · Review requested' :
        ['review required', 'suspended', 'expired'].includes(profile.identity.state) &&
        <button className="cc-button" disabled={appealing} onClick={async () => {
          setAppealing(true);
          setAppealError(false);
          try {
            await axios.post(apiOrigin + '/chef/chefhprofile/identity-appeal', { revision: profile.identity.revision });
            retry(value => value + 1);
          } catch { setAppealError(true); }
          finally { setAppealing(false); }
        }}>Request review</button>}
      {appealError && ' Refresh to check your review status.'}
    </Notice>}
    <div className="kitchen-columns">
      <section className="cc-stack">
        <div className="kitchen-row">
          <Heading>Incoming requests ({orders.length})</Heading>
          <Link className="cc-under" to="/chef/dashboard">View all</Link>
        </div>
        <Requests compact />
      </section>
      <aside className="cc-stack">
        {failed ? <><Notice tone="danger">Couldn’t load your hours and menu.</Notice>
          <Button onClick={() => retry(attempt + 1)}>Try again</Button></> :
          !profile ? <Notice>Loading your kitchen…</Notice> :
          <>
            <Card className="cc-stack">
              <Heading><CalendarDays size={22} /> Today’s hours</Heading>
              {slots.length ? slots.map(slot =>
                <div className="kitchen-row kitchen-slot" key={slot.startTime}>
                  <span><Clock size={16} /> {slot.startTime} – {slot.endTime}</span>
                  <small>Limit {slot.maxOrders} orders</small>
                </div>) : <p>No shifts scheduled for today.</p>}
              <p>{profile.isAvailable ? 'Available for orders' : 'Orders paused'} · {profile.isVerified ? 'Verified' : 'Awaiting verification'}</p>
              <Link className="cc-under" to="/chef/profile#hours">Manage availability</Link>
            </Card>
            <Card className="cc-stack">
              <Heading><Utensils size={22} /> Your menu</Heading>
              <p>{dishCount} {dishCount === 1 ? 'dish' : 'dishes'} · ₹{profile.minimumOrder || 0} minimum order</p>
              <Link className="cc-under" to="/chef/profile#menu">Manage menu</Link>
            </Card>
          </>}
      </aside>
    </div>
  </div>;
}
