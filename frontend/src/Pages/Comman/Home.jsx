import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, CalendarDays, ChefHat, CookingPot, Search } from 'lucide-react';
import { cuisines } from '../../discovery';
import { useAuth } from '../../contexts/AuthContext';
import table from '../../assets/table.webp';
import Review from '../../Components/Comman/Home/Review';

const steps = [
  [Search, 'Find your chef', 'Compare cuisines, minimum orders and reviews from customers who booked a meal.'],
  [CalendarDays, 'Choose a time', 'Pick dishes, enter your guest count and request an available slot.'],
  [CookingPot, 'Enjoy your meal', 'Once the order is complete, pay the chef directly and track confirmation in your bookings.'],
];

export default function Home() {
  const { user } = useAuth();
  const browse = user?.role === 'Customer' ? '/customer/dashboard' : '/login';
  return <main id="main-content" tabIndex={-1} className="cc-public">
    <section className="cc-shell cc-hero">
      <div>
        <p className="cc-kicker">Local kitchens</p>
        <h1>Find a home <br />chef <em>near you.</em></h1>
        <p className="cc-lead">Discover local cooks, browse their menus and book a homemade meal for your table.</p>
        <div className="cc-actions">
          <a className="cc-button" href="#cuisines">Explore chefs <ArrowRight size={19} /></a>
          <a className="cc-under" href="#how">How it works</a>
        </div>
      </div>
      <figure>
        <img src={table} alt="Paneer curry with naan, cumin rice and pickled onions" fetchPriority="high" />
        <div className="cc-seal" aria-hidden="true">
          <svg viewBox="0 0 100 100"><defs><path id="seal" d="M 50,50 m -36,0 a 36,36 0 1,1 72,0 a 36,36 0 1,1 -72,0" /></defs>
            <text><textPath href="#seal" textLength="225">HOME COOKED • LOCAL CHEFS • </textPath></text>
          </svg><ChefHat size={38} strokeWidth={1.45} />
        </div>
      </figure>
    </section>
    <section id="cuisines" className="cc-shell cc-section">
      <div className="cc-section-title"><h2>Explore by cuisine</h2>
        <Link className="cc-under" to={browse+'?browse=1'}>All chefs <ArrowRight size={18} /></Link>
      </div>
      <div className="cc-three">
        {cuisines.map((name, i) => <Link className="cc-cuisine" key={name} to={browse+'?cuisine='+name}>
          <div style={{backgroundPosition: ['left','center','right'][i]}} />
          <span>{name} <ArrowUpRight size={23} /></span>
        </Link>)}
      </div>
      {!user && <p className="cc-caption">Log in as a customer to see verified chefs, menus and available times.</p>}
    </section>
    <section id="how" className="cc-shell cc-section">
      <h2>How it works</h2>
      <ol className="cc-three">{steps.map(([Icon, title, body]) =>
        <li key={title}><Icon size={30} aria-hidden="true" /><h3>{title}</h3><p>{body}</p></li>)}</ol>
    </section>
    <section className="cc-shell cc-invite">
      <h2>Cook for your community.</h2>
      <Link className="cc-button" data-variant="secondary" to="/signup?role=Chef">Join as a chef <ArrowRight size={18} /></Link>
    </section>
    <Review />
  </main>;
}
