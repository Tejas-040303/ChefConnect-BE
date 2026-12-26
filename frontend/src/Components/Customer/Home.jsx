import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, CalendarDays } from 'lucide-react';
import { cuisines } from '../../discovery';
import { useAuth } from '../../contexts/AuthContext';
import table from '../../assets/table.webp';

export default function Home() {
  const { user } = useAuth();
  const first = user?.name?.trim().split(/\s+/)[0];
  return <div className="cc-public">
    <section className="buyer-welcome">
      <div>
        <p className="cc-kicker">Welcome back{first && ', ' + first}</p>
        <h1>What’s on <br /><em>your menu?</em></h1>
        <p className="cc-lead">Find a local chef, choose your dishes and pick a time that works for you.</p>
        <div className="cc-actions">
          <Link className="cc-button" to="/customer/dashboard">Explore chefs <ArrowRight size={18} /></Link>
          <Link className="cc-under" to="/customer/bookings"><CalendarDays size={18} />My bookings</Link>
        </div>
      </div>
      <img fetchPriority="high" src={table} alt="" />
    </section>
    <section className="cc-section">
      <h2>Browse by cuisine</h2>
      <div className="cc-three">
        {cuisines.map((name, index) => <Link className="cc-cuisine" key={name} to={'/customer/dashboard?cuisine=' + name}>
          <div style={{ backgroundPosition: ['left','center','right'][index] }} />
          <span>{name}<ArrowUpRight /></span>
        </Link>)}
      </div>
    </section>
  </div>;
}
