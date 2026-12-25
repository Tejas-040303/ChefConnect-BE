import { useRef, useState } from 'react';
import { NavLink, Link, useLocation } from 'react-router-dom';
import { ChefHat, LogOut, Menu, X } from 'lucide-react';
import { logout } from '../../contexts/AuthContext';

const destinations = [
  ['', 'Home'], ['dashboard', 'Find chefs'], ['bookings', 'Bookings'],
  ['order-history', 'History'], ['chat', 'Community'], ['profile', 'Profile'], ['settings', 'Settings'],
];

export default function CustomerNav() {
  const location = useLocation();
  const [openedAt, setOpenedAt] = useState(null);
  const open = openedAt === location.key;
  const toggle = useRef(null);
  return <header className="buyer-header" onKeyDown={event => {
    if (open && event.key === 'Escape') {
      setOpenedAt(null);
      toggle.current.focus();
    }
  }}>
    <div className="cc-shell buyer-bar">
      <Link className="cc-brand" to="/customer/"><ChefHat size={30} />ChefConnect</Link>
      <button className="buyer-toggle" ref={toggle} aria-label="Customer menu" aria-expanded={open}
        aria-controls="customer-links" onClick={() => setOpenedAt(open ? null : location.key)}>
        {open ? <X /> : <Menu />}
      </button>
      <nav id="customer-links" aria-label="Customer" data-open={open} onClick={() => setOpenedAt(null)}>
        {destinations.map(([route, label]) =>
          <NavLink key={label} end to={'/customer/' + route}>{label}</NavLink>)}
        <button onClick={logout}><LogOut size={17} />Logout</button>
      </nav>
    </div>
  </header>;
}
