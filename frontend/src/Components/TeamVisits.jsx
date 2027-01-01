import { ReportVisit } from './VisitSupport';
import VisitDispatch from './VisitDispatch';
import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { apiOrigin } from '../apiOrigin';
import { live } from '../contexts/WebSocketService';
import { Card, Heading } from '../ui';

export default function TeamVisits({ chef = false, children }) {
  const url = apiOrigin + (chef ? '/chef' : '/customer') + '/team-visits';
  const [data, setData] = useState(null);
  const [home, setHome] = useState(null);
  const [date, setDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const attempt = useRef(null);

  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const result = (await axios.get(url)).data;
        if (!active) return;
        setData(result);
        if (result.roster && !chef) {
          const saved = (await axios.get(apiOrigin + '/customer/locations')).data;
          if (active) setHome(saved);
        }
      } catch {
        if (active) setError('Could not load team reservations. Refresh to try again.');
      }
    }
    refresh();
    const timer = setInterval(refresh, 30000);
    const stop = live.addListener(event => {
      if (['BOOKING_CHANGE','VISIT_UPDATE','CONNECT'].includes(event.type)) refresh();
    });
    return () => { active = false; clearInterval(timer); stop(); };
  }, [url, chef]);

  async function submit(path, body) {
    setBusy(true);
    setError('');
    try {
      const payload = JSON.stringify(body);
      if (!path && attempt.current?.payload !== payload)
        attempt.current = { payload, key: crypto.randomUUID() };
      const response = await axios.post(url + path, body, path ? {} :
        { headers: { 'Idempotency-Key': attempt.current.key } });
      const row = response.data;
      setData(old => ({ ...old, visits: [row, ...old.visits.filter(v => v.id !== row.id)] }));
      attempt.current = null;
      if (!path) setDate('');
    } catch (e) {
      setError(e.response?.data?.message || 'Check the current reservation status before trying again.');
    } finally { setBusy(false); }
  }

  if (!data) return error ? <p role="alert">{error}</p> : null;
  if (!data.enabled && !data.visits.length) return children || null;
  if (chef && !data.visits.length) return null;
  const day = date && new Date(date).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
  const slots = data.slots?.filter(s => s.day === day) || [];
  return <section className="cc-stack mb-6">
    <Heading as={chef ? 'h2' : 'h1'}>{chef ? 'Team visits' : 'Chef collaborations'}</Heading>
    {error && <p role="alert">{error}</p>}
    {!chef && data.enabled && <Card className="cc-stack">
      {!data.roster ? <p>No shared shifts are available.</p> : <>
        <Heading>{data.names.join(' + ')}</Heading>
        <p>Two-hour home visit · Up to eight guests · {data.timeZone}</p>
        <p>All chefs must accept within five minutes. This pilot reserves time only. No payment is taken.</p>
        {!home?.location ? <a href="/customer/settings">Save an entrance in Settings</a> :
          <form key={data.roster + home.revision} className="cc-stack" onSubmit={e => {
            e.preventDefault();
            const fields = new FormData(e.currentTarget);
            submit('', { date, ...slots[Number(fields.get('shift'))], guests: Number(fields.get('guests')),
              revision: home.revision, address: home.location.address, roster: data.roster });
          }}>
            <label>Visit date <input type="date" required value={date} min={new Date().toLocaleDateString('en-CA', { timeZone: data.timeZone })}
              onChange={e => setDate(e.target.value)} /></label>
            <p>Shared days · {[...new Set(data.slots.map(s => s.day))].join(', ')}</p>
            {date && (slots.length ? <label>Visit starts <select name="shift" required>
              {slots.map((s,i) => <option key={s.startTime} value={i}>{s.startTime}</option>)}
            </select></label> : <p>Choose a day with a shared shift.</p>)}
            <label>Guests <input name="guests" type="number" min="1" max="8" defaultValue="2" required /></label>
            <label><input type="checkbox" required /> I confirm {home.location.address} for this visit and agree to route checks for all chefs.</label>
            <button className="cc-button justify-self-start" disabled={busy || !slots.length}>Request team visit</button>
          </form>}
      </>}
    </Card>}
    {data.visits.map(v => <Card key={v.id} className="cc-stack">
      <strong>{v.date} · {v.startTime} ({v.timeZone}) · {v.status}</strong>
      <p>2 hours · {v.guests} guests · {v.chefs.map(c => c.name + (c.accepted ? ' ✓' : '')).join(' · ')}</p>
      {['Confirmed', 'Completed'].includes(v.status) && v.chefs.map((c, i) => c.dispatch && (!chef || c.self) &&
        <div key={i}><strong>{c.name}</strong>
          <VisitDispatch id={v.id} initial={c.dispatch} chef={chef} member={i} />
        </div>)}
      {['Completed','Cancelled'].includes(v.status) && v.chefs.map((c,i) => (!chef || c.self) &&
        <div key={i}><strong>{c.name}</strong><ReportVisit visit={v.id} member={i} chef={chef} /></div>)}
      {v.address && <p>{v.address}</p>}
      {v.status === 'Pending' && <>
        <p>Respond by {new Date(v.expires).toLocaleTimeString()} (device time)</p>
        <div className="flex flex-wrap gap-3">
          {(chef ? (v.chefs.some(c => c.self && c.accepted) ? ['decline'] : ['accept','decline']) : ['cancel'])
            .map(action => <button key={action} type="button" disabled={busy} className="cc-button capitalize"
              onClick={() => submit('/' + v.id + '/' + action, {})}>{action}</button>)}
        </div>
      </>}
    </Card>)}
  </section>;
}
