import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Search, UserPlus, UsersRound } from 'lucide-react';
import axios from 'axios';
import { apiOrigin } from '../../apiOrigin';
import { Button, Card, Field, Heading, Modal, Notice } from '../../ui';
import './teams.css';

const endpoint = apiOrigin + '/chef/collaborations';
const expiry = when => new Date(when).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const message = error => error.response?.data?.message || 'Could not update the team. Refresh and try again.';

function Invite({ team, act, busy }) {
  const [results, setResults] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  async function search(event) {
    event.preventDefault();
    const q = new FormData(event.currentTarget).get('name').trim();
    setPending(true);
    setError('');
    try {
      const { data } = await axios.get(endpoint + '/chefs', { params: { q } });
      setResults(data.filter(c => ![...team.members, ...team.invites].some(m => m.id === c.id)));
    } catch (err) { setResults(null); setError(message(err)); }
    finally { setPending(false); }
  }
  if (team.members.length + team.invites.length >= 5)
    return <p className="team-meta">All five places are taken or reserved by invitations.</p>;
  return <details className="team-invite">
    <summary><UserPlus size={18} aria-hidden="true" /> Invite a chef</summary>
    <form onSubmit={search} className="team-search">
      <Field name="name" label="Verified chef’s name" required minLength={2} maxLength={60} disabled={pending} />
      <Button type="submit" busy={pending}><Search size={16} aria-hidden="true" />Search</Button>
    </form>
    {error && <Notice tone="danger">{error}</Notice>}
    {results?.length === 0 && <p role="status">No other verified chefs found. Try another name.</p>}
    {results?.map(c => <div className="kitchen-row team-person" key={c.id}>
      <div><strong>{c.name}</strong><p className="team-meta">{c.specialties.join(' · ')}</p></div>
      <Button disabled={busy} variant="secondary" onClick={() => act(team, 'invite', c)}>Invite</Button>
    </div>)}
  </details>;
}

function Team({ team, act, busy, canPublish, eligible }) {
  const { leader, invited, listed, name, members } = team;
  return <Card as="article" className="team-card cc-stack">
    <div className="kitchen-row">
      <Heading>{name}</Heading>
      <span className="team-tag">{invited ? 'Invitation' : listed && canPublish ? (team.issue ? 'Unavailable' : 'Published') : 'Private'}</span>
    </div>
    <p className="team-meta">{members.length} of 5 chefs{leader && ' · You lead this team'}</p>
    <ul>
      {members.map(m => <li key={m.id} className="kitchen-row team-person">
        <span>{m.name} {m.lead && <strong>· Lead</strong>}</span>
        {leader && !m.lead && <Button disabled={busy} variant="quiet" onClick={() => act(team, 'remove', m)}>Remove</Button>}
      </li>)}
      {team.invites?.map(m => <li className="kitchen-row team-person" key={m.id}>
        <span>{m.name} <small>· Invited until {expiry(m.expires)}</small></span>
        <Button disabled={busy} variant="quiet" onClick={() => act(team, 'revoke', m)}>Withdraw</Button>
      </li>)}
    </ul>
    {invited ? <>
      <p>Join by {expiry(team.expires)}. The lead can list your name and shared shifts. You decide on every visit separately.</p>
      <div className="team-actions">
        <Button disabled={busy || !eligible} onClick={() => act(team, 'accept')}>Join team</Button>
        <Button disabled={busy} variant="secondary" onClick={() => act(team, 'decline')}>Decline</Button>
      </div>
    </> : leader ? <>
      {eligible && <Invite key={team.revision} team={team} act={act} busy={busy} />}
      {team.issue ? <p className="team-meta">{team.issue}</p> :
        <div><strong>Shared shifts</strong>
          {team.slots.map(s => <p key={s.day + s.startTime}>{s.day} · {s.startTime} – {s.endTime}</p>)}
        </div>}
      <div className="team-actions">
        {listed ? <Button disabled={busy} variant="secondary" onClick={() => act(team, 'pause')}>Pause listing</Button> :
          canPublish && <Button disabled={busy || !!team.issue} onClick={() => act(team, 'publish')}>Publish team</Button>}
        <Button disabled={busy} variant="quiet" onClick={() => act(team, 'archive')}>Archive team</Button>
      </div>
    </> : <Button className="justify-self-start" disabled={busy} variant="secondary" onClick={() => act(team, 'leave')}>Leave team</Button>}
  </Card>;
}

const confirmationLabels = { remove: 'Remove chef', leave: 'Leave team', archive: 'Archive team' };
const responses = {
  invite: 'Invitation sent. It expires in seven days.', revoke: 'Invitation withdrawn.', decline: 'Invitation declined.',
  accept: 'You joined the team. You’ll decide on each visit separately.', publish: 'Team published.',
  pause: 'Listing paused.', leave: 'You left the team.', remove: 'Chef removed. The listing is paused.', archive: 'Team archived.',
};

export default function Teams({ data, failed, refresh }) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [confirm, setConfirm] = useState(null);

  async function submit(team, action, person) {
    setBusy(true);
    setConfirm(null);
    setFeedback(null);
    try {
      if (!team) await axios.post(endpoint, { name: person });
      else await axios.post(endpoint + '/' + team.id + '/' + action, { revision: team.revision, chef: person?.id });
      setFeedback({ text: responses[action] || 'Team created. Invite your first teammate.' });
      return true;
    } catch (err) {
      setFeedback({ error: true, text: message(err) });
      return false;
    } finally { await refresh(); setBusy(false); }
  }
  function act(team, action, person) {
    if (confirmationLabels[action]) setConfirm({ team, action, person });
    else submit(team, action, person);
  }
  if (failed) return <div className="cc-stack"><Notice tone="danger">Unable to load teams.</Notice>
    <Button className="justify-self-start" onClick={refresh}>Retry</Button></div>;
  if (!data) return <p role="status">Loading teams…</p>;
  if (data.mode === 'off') return <Notice>Team management is unavailable. Existing visits are in Current orders.</Notice>;
  const invitations = data.teams.filter(t => t.invited);
  const mine = data.teams.filter(t => !t.invited);
  const card = team => <Team key={team.id} team={team} act={act} busy={busy} canPublish={data.mode === 'enforce'} eligible={data.eligible} />;
  return <div className="chef-teams">
    <header className="kitchen-intro">
      <div><p className="cc-kicker">Chef collaborations</p><Heading as="h1">Your teams</Heading></div>
      <Link className="cc-button" to="/chef/order"><CalendarDays size={18} />Current orders</Link>
    </header>
    <div className="cc-stack">
      {feedback && <Notice tone={feedback.error ? 'danger' : 'info'}>{feedback.text}</Notice>}
      {!data.eligible && <Notice>Chef verification and an approved professional identity are required to create or join a team.</Notice>}
      {data.mode === 'manage' && <Notice>You can form teams now. Customer booking is currently disabled.</Notice>}
      {invitations.length > 0 && <section className="cc-stack"><Heading>Invitations ({invitations.length})</Heading>{invitations.map(card)}</section>}
      <div className="kitchen-columns">
        <section className="cc-stack">
          {mine.length ? mine.map(card) : <Card className="kitchen-empty">
            <UsersRound size={38} aria-hidden="true" /><Heading>Cook together</Heading>
            <p>Start a team or join a chef who invites you.</p>
          </Card>}
        </section>
        <aside className="cc-stack">
          {data.eligible && <Card className="cc-stack">
            <Heading>Start a team</Heading>
            <form className="cc-stack" onSubmit={async event => {
              event.preventDefault();
              const form = event.currentTarget;
              if (await submit(null, 'create', new FormData(form).get('teamName'))) form.reset();
            }}>
              <Field label="Team name" name="teamName" required minLength={2} maxLength={60} />
              <Button type="submit" busy={busy}>Create team</Button>
            </form>
          </Card>}
          <div className="team-guide cc-stack">
            <strong>How team visits work</strong>
            <p>Two to five chefs share a shift of at least two hours. Everyone must accept each booking.</p>
            <p>Membership changes pause the listing. Existing requests and confirmed visits keep their original chefs.</p>
          </div>
        </aside>
      </div>
    </div>
    <Modal open={!!confirm} title={confirmationLabels[confirm?.action]} onClose={() => setConfirm(null)}
      footer={<><Button variant="secondary" onClick={() => setConfirm(null)}>Cancel</Button>
        <Button variant="danger" onClick={() => submit(confirm.team, confirm.action, confirm.person)}>{confirmationLabels[confirm?.action]}</Button></>}>
      {confirm && <p>{confirm.action === 'remove' ? 'Remove ' + confirm.person.name + ' from' :
        confirm.action === 'leave' ? 'Leave' : 'Permanently archive'} {confirm.team.name}? New bookings will stop.
        {' '}All existing requests and visits keep their original chefs.</p>}
    </Modal>
  </div>;
}
