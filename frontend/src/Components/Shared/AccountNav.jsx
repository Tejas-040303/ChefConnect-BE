import { useRef, useState } from 'react';
import { NavLink, Link, useLocation } from 'react-router-dom';
import { Bell, ClipboardList, GraduationCap, CalendarDays, ChefHat, CircleUserRound, History, House, LogOut, Menu, MessagesSquare, Search, Settings, Users, X } from 'lucide-react';
import { logout } from '../../contexts/AuthContext';

const customerTabs = [
  ['', 'Home', House], ['dashboard', 'Chefs', Search], ['collaborations', 'Teams', Users], ['bookings', 'Bookings', CalendarDays],
  ['order-history', 'History', History], ['chat', 'Chat', MessagesSquare], ['profile', 'Profile', CircleUserRound],
];

const chefTabs = [
  ['', 'Home', House], ['dashboard', 'Requests', Bell], ['order', 'Orders', ClipboardList],
  ['history', 'History', History], ['chat', 'Chat', MessagesSquare],
  ['training', 'Training', GraduationCap], ['profile', 'Profile', CircleUserRound],
];

export default function AccountNav({ chef = false }) {
  const role = chef ? 'Chef' : 'Customer';
  const base = chef ? '/chef/' : '/customer/';
  const destinations = chef ? chefTabs : customerTabs;
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const toggle = useRef(null);
  const section = pathname.toLowerCase().split('/')[2] || '';
  const active = section === 'chef-profile' ? 'profile' : ['chefcompletedetails', 'bookthischef'].includes(section) ? 'dashboard'
    : ['booking', 'booking-confirmation', 'payment'].includes(section) ? 'bookings' : section;

  return <>
    <header className="buyer-header" onKeyDown={event => {
      if (open && event.key === 'Escape') {
        setOpen(false);
        toggle.current.focus();
      }
    }}>
      <div className="cc-shell buyer-bar">
        <Link className="cc-brand" to={base}><ChefHat size={30} />ChefConnect</Link>
        <div onBlur={event => {
          if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
        }}>
          <button className="buyer-toggle" ref={toggle} aria-label={role + " menu"} aria-expanded={open}
            aria-controls="account-links" onClick={() => setOpen(!open)}>
            {open ? <X /> : <Menu />}
          </button>
          <nav id="account-links" aria-label="Account" data-open={open} onClick={() => setOpen(false)}>
            <NavLink to={chef ? '/chef/setting' : '/customer/settings'}><Settings size={17} aria-hidden="true" />Settings</NavLink>
            <button onClick={logout}><LogOut size={17} />Logout</button>
          </nav>
        </div>
      </div>
    </header>
    <nav className="buyer-dock" aria-label={role}>
      {destinations.map(([route, label, Icon]) =>
        <Link key={label} to={base + route} aria-current={active === route ? 'page' : undefined}
          onClick={() => setOpen(false)}>
          <Icon size={22} aria-hidden="true" />{label}
        </Link>)}
    </nav>
  </>;
}
