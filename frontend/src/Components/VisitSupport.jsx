import React, { useEffect, useState } from 'react';
import axios from 'axios';
import adminApi from '../adminApi';
import { apiOrigin } from '../apiOrigin';
import { live } from '../contexts/WebSocketService';

const endpoint = chef => apiOrigin + (chef ? '/chef' : '/customer') + '/recovery';
const time = value => new Date(value).toLocaleString();
const failure = e => e.response?.data?.message || 'Could not reach visit support. Refresh and try again.';
const safety = 'If you are in danger, leave safely and contact local emergency services. This inbox is not an emergency line.';
const privacy = 'Only support can see your message. Leave out private addresses, bank details, passwords and home footage.';
const reasons = { safety: 'Safety', quality: 'Meal quality', conduct: 'Conduct', incomplete: 'Incomplete work',
  'non-delivery': 'Service not provided', amount: 'Incorrect amount', repayment: 'Missing repayment', other: 'Other' };
const labels = { open: 'Case opened', reply: 'Private reply', safety: 'Safety concern', appeal: 'Appeal',
  claim: 'Assigned', note: 'Internal note', escalate: 'Escalated', update: 'Support update', resolve: 'Decision' };

export function ReportVisit({ visit, member, chef = false }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [reference, setReference] = useState('');
  async function send(e) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setBusy(true);
    setError('');
    try {
      const result = await axios.post(endpoint(chef), { visit, member,
        reason: data.get('issue'), message: data.get('statement') });
      setReference(result.data.id);
      live.notify({ type: 'CASE_UPDATE' });
    } catch (err) { setError(failure(err)); } finally { setBusy(false); }
  }
  return <details className="my-4 break-words">
    <summary className="cursor-pointer underline">Get help with this visit</summary>
    <p className="my-2">Follow your case in Visit support under {chef ? 'Current orders' : 'Bookings'}.</p>
    {reference ? <p role="status" className="break-all">Case opened · {reference}</p> :
      <form onSubmit={send} className="cc-stack">
        <p>{safety}</p>
        <label>Issue type<select className="cc-control" name="issue" required defaultValue="">
          <option value="">Choose a topic</option>
          {Object.entries(reasons).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <label>Private statement<textarea required maxLength={1000} className="cc-control" name="statement" /></label>
        <small>{privacy}</small>
        {error && <p role="alert">{error}</p>}
        <button type="submit" disabled={busy} className="cc-button justify-self-start">Open support case</button>
      </form>}
  </details>;
}

function Thread({ row, api, path, admin, refresh }) {
  const [detail, setDetail] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [action, setAction] = useState('');
  const [message, setMessage] = useState('');
  const url = path + '/' + row.id;
  useEffect(() => {
    let active = true;
    api.get(url).then(r => {
      if (active) setDetail(old => old && old.revision > r.data.revision ? old : r.data);
    }).catch(e => { if (active) setError(failure(e)); });
    return () => { active = false; };
  }, [api, url, row.revision, row.actions.overdue, row.actions.appeal]);
  if (!detail) return error ? <p role="alert">{error}</p> : <p>Loading messages…</p>;
  const { actions, stopped, state, revision } = detail;
  const options = actions.manage ? ['note','update','escalate','resolve'] :
    actions.appeal ? ['appeal'] : actions.reply ? ['reply'] : [];
  if (actions.safety) options.push('safety');
  const chosen = options.includes(action) ? action : options[0];
  const shared = ['update','resolve'].includes(chosen);
  const endVisit = chosen === 'resolve' && stopped && state === 'Open';
  async function send(operation) {
    setBusy(true);
    setError('');
    try {
      const result = await api.post(url + '/' + operation, { revision, message, endVisit });
      setDetail(result.data);
      setMessage('');
      setAction('');
      refresh();
    } catch (e) {
      setError(failure(e));
      refresh();
    } finally { setBusy(false); }
  }
  return <section className="cc-stack mt-4">
    {admin && <>
      <p>Chef {detail.chef} · Customer {detail.customer} · {detail.total == null ? 'Team reservation' : 'Booked ₹' + detail.total}</p>
      <p>Owner · {detail.owner || 'Unassigned'}{detail.safety && ' · Contact the safety lead immediately'}</p>
    </>}
    <ol className="cc-stack">
      {detail.events.map((event,i) => <li key={i} className="border-l-2 pl-3">
        <strong>{labels[event.action]}</strong> · {time(event.at)}
        {admin && <p className="text-sm">{event.role} · {event.actor}{event.due && ' · Due ' + time(event.due)}</p>}
        {event.message && <p className="whitespace-pre-wrap">{event.message}</p>}
      </li>)}
    </ol>
    {error && <p role="alert">{error}</p>}
    {actions.claim && <button type="button" className="cc-button justify-self-start" disabled={busy}
      onClick={() => send('claim')}>{detail.assigned ? 'Take over overdue case' : 'Claim case'}</button>}
    {admin && state === 'Appealed' && !actions.claim && !actions.manage &&
      <p>A different reviewer must handle this appeal.</p>}
    {actions.appeal && <p>Either participant can request one independent review of this decision.</p>}
    {options.length > 0 && <form className="cc-stack" onSubmit={e => { e.preventDefault(); send(chosen); }}>
      <label>Case action<select className="cc-control" value={chosen} disabled={busy}
        onChange={e => { setAction(e.target.value); setMessage(''); }}>
        {options.map(key => <option value={key} key={key}>{
          ({ escalate: 'Escalate to shift lead', resolve: 'Resolve case', update: 'Share update', appeal: 'Request independent review' })[key] || labels[key]
        }</option>)}
      </select></label>
      {chosen === 'safety' && <p role="alert">{admin ? 'Contact the safety lead immediately.' : safety}</p>}
      <small>{admin ? shared ? 'Both parties will see this message. Explain the decision without quoting private statements.' :
        'Internal to support. Include the reason and any follow-up needed.' : privacy}</small>
      <label>{admin ? shared ? 'Shared message' : 'Internal message' : 'Private message'}
        <textarea className="cc-control" value={message} required maxLength={1000} disabled={busy}
          onChange={e => setMessage(e.target.value)} />
      </label>
      {chosen === 'resolve' && <p>This decision does not issue a refund, charge anyone or approve payment.</p>}
      {endVisit && <label><input required type="checkbox" /> End this stopped visit. A team reservation is cancelled
        once all stops are resolved and all other handovers accepted.</label>}
      <button className="cc-button justify-self-start" type="submit" disabled={busy}>
        {shared ? chosen === 'resolve' ? 'Share decision' : 'Share update' : admin ? 'Save action' : 'Send privately'}
      </button>
    </form>}
  </section>;
}

export default function VisitSupport({ admin = false, chef = false }) {
  const api = admin ? adminApi : axios;
  const path = admin ? '/recovery' : endpoint(chef);
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [archive, setArchive] = useState(false);
  const [error, setError] = useState('');
  const [open, setOpen] = useState('');
  const [version, setVersion] = useState(0);
  const [query, setQuery] = useState('');
  const refresh = () => setVersion(n => n + 1);
  useEffect(() => {
    let request = 0;
    let active = true;
    const load = async () => {
      const pending = ++request;
      try {
        const r = await api.get(path, { params: { page, archive, id: query || undefined } });
        if (!active || pending !== request) return;
        setItems(r.data.cases);
        setMore(r.data.more);
        setError('');
      } catch (e) { if (active && pending === request) setError(failure(e)); }
    };
    load();
    const timer = setInterval(load, 30000);
    const off = live.addListener(e => {
      if (['VISIT_UPDATE','CASE_UPDATE','BOOKING_CHANGE','CONNECT'].includes(e.type)) load();
    });
    return () => { active = false; clearInterval(timer); off(); };
  }, [api, path, page, archive, version, query]);
  if (!admin && !error && !items.length && page === 1) return null;
  return <section className="cc-card cc-stack my-5">
    <div className="flex flex-wrap items-center gap-3 justify-between">
      <h2>Visit support</h2>
      <button type="button" className="underline" onClick={refresh}>Refresh cases</button>
    </div>
    {admin ? <form className="flex flex-wrap items-center gap-3" onSubmit={e => {
      e.preventDefault();
      setPage(1);
      setOpen('');
      setQuery(e.currentTarget.elements.reference.value.trim().toLowerCase());
    }}>
      <label>Case ID<input className="cc-control" name="reference" pattern="[a-fA-F0-9]{24}" maxLength={24} /></label>
      <button className="cc-button" type="submit">Find case</button>
      <button className="underline" type="button" onClick={e => {
        e.currentTarget.form.reset(); setOpen(''); setPage(1); setQuery(''); setArchive(!archive && !query);
      }}>{archive || query ? 'Back to open cases' : 'Show decisions'}</button>
    </form> : <p>{safety}</p>}
    {error && <p role="alert">{error}</p>}
    {!items.length && !error && <p>No cases in this view.</p>}
    {items.map(row => <article key={row.id} className="border-t pt-3 min-w-0">
      <button type="button" className="text-left underline" aria-expanded={open === row.id}
        onClick={() => setOpen(id => id === row.id ? '' : row.id)}>Case {row.id}</button>
      <p><strong className={row.due && (row.safety || row.actions.overdue) ? 'text-danger' : ''}>{row.state}{!row.due ? '' : row.safety ? ' · Urgent safety review' : row.escalated ? ' · Escalated' : ''}
        {row.actions.overdue ? ' · Overdue' : ''}</strong> · {row.due ? row.assigned ? 'Assigned' : 'Awaiting reviewer' : 'Decision recorded'}
        {admin && ' · ' + (reasons[row.reason] || row.reason)}</p>
      <p>Visit {row.visit}{row.member != null && ' · Team member ' + (row.member + 1)}</p>
      {row.due && <p>Next update due {time(row.due)}</p>}
      {row.appealBy && <p>Appeal deadline {time(row.appealBy)}</p>}
      {open === row.id && <Thread {...{ row, api, path, admin, refresh }} />}
    </article>)}
    <div className="flex flex-wrap gap-4">
      {page > 1 && <button className="underline" type="button" onClick={() => setPage(page - 1)}>Previous cases</button>}
      {more && <button className="underline" type="button" onClick={() => setPage(page + 1)}>More cases</button>}
    </div>
  </section>;
}
