import { ReportVisit } from './VisitSupport';
import VisitDispatch from './VisitDispatch';
import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { apiOrigin } from '../apiOrigin';
import { live } from '../contexts/WebSocketService';
import { Button, Card, Field, Heading } from '../ui';

export default function TeamVisits({ chef = false, children }) {
  const url = apiOrigin + (chef ? '/chef' : '/customer') + '/team-visits';
  const [data, setData] = useState(null);
  const [home, setHome] = useState(null);
  const [selected, select] = useState('');
  const [date, setDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const attempt = useRef(null);
  const generation = useRef(0);

  useEffect(() => {
    async function refresh() {
      const run = ++generation.current;
      try {
        const result = (await axios.get(url)).data;
        if (run !== generation.current) return;
        setData(result);
        if (result.teams?.length && !chef) {
          const saved = (await axios.get(apiOrigin + '/customer/locations')).data;
          if (run === generation.current) setHome(saved);
        }
      } catch {
        if (run === generation.current) setError('Could not load team reservations. Refresh to try again.');
      }
    }
    refresh();
    const timer = setInterval(refresh, 30000);
    const stop = live.addListener(event => {
      if (['BOOKING_CHANGE','VISIT_UPDATE','CONNECT'].includes(event.type)) refresh();
    });
    return () => { generation.current++; clearInterval(timer); stop(); };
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
      // A slower pre-submit refresh must not overwrite a newly saved visit.
      generation.current++;
      const row = response.data;
      setData(old => ({ ...old, visits: [row, ...old.visits.filter(v => v.id !== row.id)] }));
      attempt.current = null;
      if (!path) { setDate(''); select(''); }
    } catch (e) {
      setError(e.response?.data?.message || 'Check the current reservation status before trying again.');
    } finally { setBusy(false); }
  }

  if (!data) return error ? <p role="alert">{error}</p> : null;
  if (!data.enabled && !data.visits.length) return children || null;
  if (chef && !data.visits.length) return null;
  const day = date && new Date(date).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
  const team = data.teams?.find(t => t.roster === selected);
  const slots = team?.slots.filter(s => s.day === day) || [];
  return <section className="cc-stack mb-6 [overflow-wrap:anywhere]">
    <Heading as={chef ? 'h2' : 'h1'}>{chef ? 'Team visits' : 'Chef collaborations'}</Heading>
    {error && <p role="alert">{error}</p>}
    {!chef && data.enabled && <>
      <p>Two-hour home visits · Up to eight guests · {data.timeZone}</p>
      {!data.teams.length ? <Card>No shared shifts are available yet.</Card> :
        <div className="grid gap-4 md:grid-cols-2">
          {data.teams.map(t => <Card key={t.roster} className="cc-stack min-w-0 break-words">
            <Heading>{t.name}</Heading>
            <p>{t.names.join(' · ')}</p>
            <p className="text-sm">Shared days · {[...new Set(t.slots.map(s => s.day))].join(', ')}</p>
            <Button className="justify-self-start" variant={team === t ? 'primary' : 'secondary'}
              aria-pressed={team === t} disabled={busy} onClick={() => {
                setDate(''); setError(''); select(t.roster);
              }}>{team === t ? 'Selected' : 'Choose team'}</Button>
          </Card>)}
        </div>}
      {selected && !team && <p role="alert">This team changed. Review the available teams again.</p>}
      {team && <Card className="cc-stack">
        <Heading>Request a visit with {team.name}</Heading>
        <p>{team.names.join(' · ')}</p>
        <p>All chefs must accept within five minutes. This pilot reserves time only. No payment is taken.</p>
        {!home?.location ? <a href="/customer/settings">Save an entrance in Settings</a> :
          <form key={team.roster + '/' + home.revision} className="cc-stack" onSubmit={e => {
            e.preventDefault();
            const fields = new FormData(e.currentTarget);
            const slot = slots.find(s => s.startTime === fields.get('shift'));
            if (!slot) return;
            submit('', { date, ...slot, guests: Number(fields.get('guests')),
              revision: home.revision, address: home.location.address, roster: team.roster });
          }}>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Visit date" type="date" required value={date}
                min={new Date().toLocaleDateString('en-CA', { timeZone: data.timeZone })}
                onChange={e => setDate(e.target.value)} />
              <Field as="select" label="Visit starts" name="shift" required disabled={!slots.length}>
                {!slots.length && <option value="">Choose a shared day</option>}
                {slots.map(s => <option key={s.startTime} value={s.startTime}>{s.startTime}</option>)}
              </Field>
              <Field label="Guests" name="guests" type="number" min="1" max="8" defaultValue="2" required />
            </div>
            {date && !slots.length && <p role="status">Choose a day with a shared shift.</p>}
            <label><input type="checkbox" required /> I confirm {home.location.address} for this visit and agree to route checks for all chefs.</label>
            <Button type="submit" className="justify-self-start" disabled={busy || !slots.length}>Request team visit</Button>
          </form>}
      </Card>}
    </>}
    {data.visits.map(v => <Card key={v.id} className="cc-stack">
      {v.teamName && <Heading>{v.teamName}</Heading>}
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
