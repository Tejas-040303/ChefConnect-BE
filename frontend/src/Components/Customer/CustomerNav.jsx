import { useRef, useState } from 'react';
import { NavLink, Link, useLocation } from 'react-router-dom';
import { CalendarDays, ChefHat, CircleUserRound, History, House, LogOut, Menu, MessagesSquare, Search, Settings, Users, X } from 'lucide-react';
import { logout } from '../../contexts/AuthContext';

const destinations = [
  ['', 'Home', House], ['dashboard', 'Chefs', Search], ['collaborations', 'Teams', Users], ['bookings', 'Bookings', CalendarDays],
  ['order-history', 'History', History], ['chat', 'Chat', MessagesSquare], ['profile', 'Profile', CircleUserRound],
];

export default function CustomerNav() {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const toggle = useRef(null);
  const section = pathname.toLowerCase().split('/')[2] || '';
  const active = ['chefcompletedetails', 'bookthischef'].includes(section) ? 'dashboard'
    : ['booking', 'booking-confirmation', 'payment'].includes(section) ? 'bookings' : section;

  return <>
    <header className="buyer-header" onKeyDown={event => {
      if (open && event.key === 'Escape') {
        setOpen(false);
        toggle.current.focus();
      }
    }}>
      <div className="cc-shell buyer-bar">
        <Link className="cc-brand" to="/customer/"><ChefHat size={30} />ChefConnect</Link>
        <div onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
        }}>
          <button className="buyer-toggle" ref={toggle} aria-label="Customer menu" aria-expanded={open}
            aria-controls="customer-links" onClick={() => setOpen(!open)}>
            {open ? <X /> : <Menu />}
          </button>
          <nav id="customer-links" aria-label="Account" data-open={open} onClick={() => setOpen(false)}>
            <NavLink to="/customer/settings"><Settings size={17} aria-hidden="true" />Settings</NavLink>
            <button onClick={logout}><LogOut size={17} />Logout</button>
          </nav>
        </div>
      </div>
    </header>
    <nav className="buyer-dock" aria-label="Customer">
      {destinations.map(([route, label, Icon]) =>
        <Link key={label} to={'/customer/' + route} aria-current={active === route ? 'page' : undefined}
          onClick={() => setOpen(false)}>
          <Icon size={22} aria-hidden="true" />{label}
        </Link>)}
    </nav>
  </>;
}
