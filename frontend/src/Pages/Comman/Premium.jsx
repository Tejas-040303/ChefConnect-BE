import { Link } from 'react-router-dom';
import { Card } from '../../ui';
const plans = [
  ['Bronze', 'Free', 'Browse chefs, book meals and chat with your chef. Chefs can list dishes and manage availability.'],
  ['Silver', 'Preview', 'Planned benefits include chef tutorials, community support and recipe analytics.'],
  ['Gold', 'Preview', 'Planned benefits include individual mentoring sessions and priority support.'],
];
export default function Premium() {
  return <main id="main-content" tabIndex={-1} className="cc-public cc-shell cc-plans">
    <p className="cc-kicker">Membership</p><h1>Choose your <em>plan.</em></h1>
    <p className="cc-lead">Start with a free account. Meals are priced separately by each chef. Paid memberships are still in development.</p>
    <div className="cc-three">{plans.map(([name, status, body], i) =>
      <Card key={name}><strong>{status}</strong><h2>{name}</h2><p>{body}</p>
        <Link className="cc-under" to={i ? '/contact' : '/signup'}>{i ? 'Ask about '+name : 'Create an account'}</Link>
      </Card>)}</div>
  </main>;
}
