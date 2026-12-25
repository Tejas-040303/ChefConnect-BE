import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ChefHat, Menu, X } from 'lucide-react';
import { useAuth } from '../../../contexts/AuthContext';

export function Brand() {
  return <Link className="cc-brand" to="/"><ChefHat aria-hidden="true" size={32} />ChefConnect</Link>;
}

export default function Navbar() {
  const [open, setOpen] = useState(false);
  const toggle = useRef(null);
  const location = useLocation();
  const { user } = useAuth();
  useEffect(() => {
    setOpen(false);
    if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
    else window.scrollTo(0, 0);
    document.title = (location.pathname === '/' ? 'Find a home chef' :
      location.pathname.slice(1).split('/')[0].replaceAll('-', ' ')) + ' | ChefConnect';
  }, [location]);
  return <header className="cc-public-header" onKeyDown={event => {
    if (event.key === 'Escape' && open) { setOpen(false); toggle.current.focus(); }
  }}>
    <div className="cc-shell cc-bar">
      <Brand />
      <button type="button" className="cc-menu" ref={toggle} aria-label="Menu" aria-expanded={open}
        aria-controls="public-links" onClick={() => setOpen(!open)}>{open ? <X /> : <Menu />}</button>
      <nav id="public-links" aria-label="Main" data-open={open}>
        <NavLink to="/">Home</NavLink><NavLink to="/about">About</NavLink>
        <NavLink to="/premium">Premium</NavLink><NavLink to="/contact">Contact</NavLink>
        <div className="cc-account">
          {user ? <Link className="cc-button" to={user.role === 'Chef' ? '/chef/' : '/customer/dashboard'}>My dashboard</Link> :
            <><Link to="/login">Log in</Link><Link className="cc-button" to="/signup">Sign up</Link></>}
        </div>
      </nav>
    </div>
  </header>;
}
