import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { apiOrigin } from '../apiOrigin';
import DietaryRequirements, { needsReview } from './Chef/DietaryRequirements';
import { live } from '../contexts/WebSocketService';

const endpoint = chef => apiOrigin + (chef ? '/chef' : '/customer') + '/changes';
const message = e => e.response?.data?.message || 'Refresh the booking and try again.';

export function ChangeRequests({ chef = false }) {
  const [confirmed, setConfirmed] = useState({});
  const [rows, setRows] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const load = () => axios.get(endpoint(chef)).then(r => setRows(r.data)).catch(() => setError('Could not refresh visit changes.'));
    load();
    const timer = setInterval(load, 30000);
    const stop = live.addListener(e => { if (['BOOKING_CHANGE','CONNECT'].includes(e.type)) load(); });
    return () => { clearInterval(timer); stop(); };
  }, [chef]);
  async function decide(row, action) {
    setBusy(true);
    try {
      await axios.post(endpoint(chef) + '/' + row.id + '/' + action,
        action === 'accept' ? { dietaryAcknowledged: confirmed[row.id] === true } : {});
      window.location.reload();
    } catch (e) { setError(message(e)); setBusy(false); }
  }
  return <>
    {error && <p role="alert">{error}</p>}
    {rows.map(r => <section key={r.id} className="cc-stack rounded-xl border p-4 my-4">
      <strong>Proposed visit · {r.chef}</strong>
      <p>{r.date.slice(0,10)} · {r.start} ({r.zone}) · {r.duration} h · {r.guests} guests · ₹{r.total}</p>
      <p>{r.dishes.join(', ')}</p>
      {chef && <DietaryRequirements order={r} checked={!!confirmed[r.id]}
        onChange={value => setConfirmed(prev => ({ ...prev, [r.id]: value }))} />}
      <p>Original stays confirmed until acceptance. Respond by {new Date(r.expires).toLocaleTimeString()} (device time).</p>
      <div className="flex flex-wrap gap-3">{(chef ? ['accept','decline'] : ['withdraw']).map(a =>
        <button type="button" className="cc-button capitalize" disabled={busy || (a === 'accept' && needsReview(r) && !confirmed[r.id])} key={a} onClick={() => decide(r,a)}>{a} change</button>)}</div>
    </section>)}
  </>;
}

export function VisitChanges({ id, chef, team }) {
  const [quote, setQuote] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reason, setReason] = useState('');
  const [candidate, setCandidate] = useState('');
  const [date, setDate] = useState('');
  async function run(action) {
    setBusy(true);
    setError('');
    try {
      const result = await axios.post(endpoint(chef) + '/' + id + '/' + action, {
        team, version: quote?.version, reason, chef: candidate, date, consent: action === 'propose',
      });
      if (action === 'preview') {
        setQuote(result.data);
        setDate(result.data.date.slice(0,10));
        setCandidate('');
      } else window.location.reload();
    } catch (e) { setError(message(e)); }
    finally { setBusy(false); }
  }
  return <div className="cc-stack">
    <button type="button" className="underline text-left" disabled={busy}
      onClick={() => quote ? setQuote(null) : run('preview')}>
      {quote ? 'Close options' : team ? 'Review team cancellation' : chef ? 'Review cancellation' : 'Change or cancel visit'}
    </button>
    {quote && <>
      <strong>{team ? 'Entire team' : 'This visit only'} · {quote.date.slice(0,10)} · {quote.start} ({quote.zone})</strong>
      <p>Cancellation preview · ₹{quote.releasedTotal} released · ₹0 fee · ₹0 refund. Simulation only. No money moves.</p>
      <label>Reason <select value={reason} onChange={e => setReason(e.target.value)}>
        <option value="">Choose a reason</option>
        <option value="plans">Plans changed</option>
        <option value="unavailable">Unavailable</option>
        <option value="emergency">Emergency</option>
      </select></label>
      <button type="button" disabled={!reason || busy} className="cc-button" onClick={() =>
        window.confirm(team ? 'Cancel this visit for every team member?' : 'Cancel this confirmed visit?') && run('cancel')}>Confirm cancellation</button>
      {!team && !chef && <>
        <strong>Request a different date or chef</strong>
        <p>Same time, menu and price. Your original booking stays confirmed until the proposed chef accepts. Availability is checked on request.</p>
        <label>Proposed chef <select value={candidate} onChange={e => setCandidate(e.target.value)}>
          <option value="">Choose a chef</option>
          {quote.options.map(c => <option value={c.id} key={c.id}>{c.name}</option>)}
        </select></label>
        <label>New date <input type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
        <button type="button" className="cc-button" disabled={busy || !candidate || !date} onClick={() =>
          window.confirm('Replace this booking if ' + quote.options.find(c => c.id === candidate).name +
            ' accepts ' + date + ' at ' + quote.start + ' for ₹' + quote.releasedTotal + '?') && run('propose')}>Request change</button>
      </>}
    </>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
