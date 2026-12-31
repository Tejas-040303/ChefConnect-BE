import { VisitChanges } from './VisitChanges';
import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { apiOrigin } from '../apiOrigin';
import { live } from '../contexts/WebSocketService';

const labels = {
  scheduled: 'Waiting for household readiness', ready: 'Household ready',
  travelling: 'Chef on the way', arrived: 'Arrival awaiting customer confirmation',
  working: 'Service in progress', handover: 'Handover awaiting customer confirmation',
  accepted: 'Handover accepted', verified: 'Arrival verified', review: 'Visit stopped for support review',
};

export default function VisitDispatch({ id, initial, chef = false, member, children }) {
  const [state, setState] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [checks, setChecks] = useState({});
  const [concern, setConcern] = useState('');
  const [delay, setDelay] = useState(15);
  const [now, setNow] = useState(Date.now);
  const url = apiOrigin + (chef ? '/chef' : '/customer') + '/dispatch/' + id;
  useEffect(() => {
    if (!initial) return;
    const accept = next => setState(old => !old || next.revision >= old.revision ? next : old);
    accept(initial);
    if (initial.state === 'accepted') return;
    const refresh = () => {
      setNow(Date.now());
      axios.get(url, { params: { member } }).then(r => accept(r.data)).catch(() =>
        setError('Could not refresh visit status. Check your connection.'));
    };
    const off = live.addListener(event => {
      if (event.type === 'CONNECT') refresh();
      if (event.type === 'VISIT_UPDATE' && event.id === id && event.member === member) accept(event.dispatch);
    });
    const timer = setInterval(refresh, 30000);
    return () => { off(); clearInterval(timer); };
  }, [initial, id, member, url]);
  if (!state) return children || null;
  const { state: phase, revision, start, eta, opens } = state;
  const time = value => new Date(value).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
  const waiting = ['ready', 'travelling'].includes(phase);
  const late = now > +new Date(start) && (waiting || phase === 'scheduled');
  async function send(action) {
    if (['report', 'blocked'].includes(action) && !window.confirm('Stop this visit and flag it for support review?')) return;
    setBusy(true);
    setError('');
    try {
      const result = await axios.post(url + '/' + action, { member, revision,
        ...checks, concern, contactAttempted: ['missingChef','noAccess'].includes(action),
        ...(action === 'delay' && { delayMinutes: Number(delay) }) });
      setState(old => result.data.revision >= old.revision ? result.data : old);
    } catch (e) {
      setError(e.response?.data?.message || 'Refresh this visit before retrying.');
    } finally { setBusy(false); }
  }
  const service = state.serviceVersion === 1 && ['verified','working','handover','accepted'].includes(phase);
  const tick = (name, label) => <label className="flex gap-2 items-start">
    <input type="checkbox" className="mt-1" checked={!!checks[name]}
      onChange={e => setChecks({ ...checks, [name]: e.target.checked })} />{label}
  </label>;
  const button = (action, label) => <button type="button" className="cc-button" disabled={busy}
    onClick={() => send(action)}>{label}</button>;
  return <section className="cc-stack my-4 rounded-xl border p-4">
    <strong role="status">{state.reviewClosedAt ? 'Visit stopped · Review complete' : labels[phase]}</strong>
    <p>Visit {time(start)} · Device time</p>
    {waiting && eta && <p>Estimated arrival {time(eta)}</p>}
    {waiting && state.delayMinutes && <p>Chef reported a {state.delayMinutes} min delay.</p>}
    {late && <p role="alert">Arrival overdue. Contact the other party or report a problem.</p>}
    {chef && phase === 'ready' && <p>Departure window opens {time(opens)}. Check access and supplies before leaving.</p>}
    {!chef && phase === 'scheduled' && <p>Confirm access, groceries and an adult on site within 24 hours of the departure window.</p>}
    {!chef && phase === 'arrived' && <p>Only confirm after meeting the assigned chef and checking their identity. This does not authorize payment.</p>}
    {chef && phase === 'working' && now >= Date.parse(state.closes) &&
      <p role="alert">The booked time has ended. Contact support about delays and finish handover before the next trip.</p>}
    {state.startedAt && <p>Started {time(state.startedAt)}</p>}
    {state.workedSeconds != null && <p>Service time · {Math.floor(state.workedSeconds / 60)} min {state.workedSeconds % 60} sec</p>}
    {state.handedOverAt && <p>Handed over {time(state.handedOverAt)} · Meal, storage guidance and cleanup recorded.</p>}
    {state.acknowledgedAt && <p>Accepted {time(state.acknowledgedAt)}</p>}
    {['scheduled','ready'].includes(phase) && state.serviceVersion === 1 && now < +new Date(start) &&
      <VisitChanges id={id} team={member !== undefined} chef={chef} />}
    {((!chef && late) || (chef && phase === 'arrived')) && <button className="underline" disabled={busy} type="button"
      onClick={() => window.confirm('Have you checked the entrance, attempted contact and waited 15 minutes if safe? Send this to support for review?') &&
        send(chef ? 'noAccess' : 'missingChef')}>{chef ? 'Report no access' : 'Report missing chef'}</button>}
    {service ? <>
      {phase === 'verified' && (chef ? <>
        {tick('safetyChecked', 'I checked kitchen safety, ingredients, dietary needs and the agreed menu.')}
        {button('start','Start service')}
      </> : <p>Waiting for the chef to start service.</p>)}
      {phase === 'working' && chef && <>
        {tick('meal','I handed over the agreed dishes and portions.')}
        {tick('storage','I explained storage and reheating.')}
        {tick('cleanup','I finished cleanup.')}
        {button('handover','Submit handover')}
      </>}
      {phase === 'handover' && !chef && <>
        <p>Accept only after checking the meal and cleanup. Payment is a separate step.</p>
        {button('acknowledge','Accept handover')}
      </>}
      {phase !== 'accepted' && <details>
        <summary className="cursor-pointer underline">Report a service problem</summary>
        <label>Reason <select value={concern} onChange={e => setConcern(e.target.value)}>
          <option value="">Choose a reason</option>
          <option value="safety">Safety concern</option>
          <option value="incomplete">Incomplete work</option>
          <option value="quality">Meal quality</option>
          <option value="access">Access problem</option>
          <option value="other">Other</option>
        </select></label>
        <p>This stops the visit and sends it for review. Leave immediately if unsafe.</p>
        {button(chef ? 'stop' : 'dispute','Send for review')}
      </details>}
    </> : phase === 'verified' ? children : phase === 'review' ?
      <p>{state.reviewClosedAt ? 'This review has ended.' : 'Check Visit support under ' + (chef ? 'Current orders' : 'Bookings') + ' for updates.'}
        {' '}Visit {id}. If unsafe, leave immediately and contact local emergency services.</p> :
      <div className="flex flex-wrap items-center gap-3">
        {!chef && phase === 'scheduled' && button('ready','Household ready')}
        {chef && phase === 'ready' && button('depart','Start journey')}
        {chef && phase === 'travelling' && button('arrive','Report arrival')}
        {chef && waiting && <>
          <label>Delay (min) <input className="border rounded p-1 w-20" type="number" min="1" max="120" value={delay}
            onChange={e => setDelay(e.target.value)} /></label>
          {button('delay','Report delay')}
        </>}
        {!chef && phase === 'arrived' && button('verify','Confirm chef arrival')}
        <label><input type="checkbox" checked={concern === 'safety'}
          onChange={e => setConcern(e.target.checked ? 'safety' : '')} /> Urgent safety concern</label>
        {concern === 'safety' && <p>If unsafe, leave and contact local emergency services immediately.</p>}
        <button type="button" className="underline" disabled={busy} onClick={() => send(chef ? 'blocked' : 'report')}>
          Report a problem
        </button>
      </div>}
    {error && <p role="alert">{error}</p>}
  </section>;
}
