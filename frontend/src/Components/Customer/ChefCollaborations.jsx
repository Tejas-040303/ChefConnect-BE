import TeamVisits from '../TeamVisits';
import { Link } from 'react-router-dom';
import { ArrowRight, CookingPot, Utensils } from 'lucide-react';
import { Card, Heading } from '../../ui';

export default function ChefCollaborations() {
  return <TeamVisits><section className="buyer-directory cc-stack">
    <p className="cc-kicker">Chef teams · Coming soon</p>
    <Heading as="h1">Chef collaborations</Heading>
    <p>Team bookings aren’t open yet. Here’s what we’re planning.</p>
    <div className="grid gap-5 sm:grid-cols-2">
      <Card className="cc-stack">
        <Utensils aria-hidden="true" />
        <Heading>Group catering</Heading>
        <p>Bring chefs together to serve a shared menu at a celebration or gathering.</p>
      </Card>
      <Card className="cc-stack">
        <CookingPot aria-hidden="true" />
        <Heading>Cooking masterclasses</Heading>
        <p>Learn techniques from different chefs as they prepare a meal together.</p>
      </Card>
    </div>
    <Link className="cc-button justify-self-start" to="/customer/dashboard">Find a single chef <ArrowRight size={18} /></Link>
  </section></TeamVisits>;
}
