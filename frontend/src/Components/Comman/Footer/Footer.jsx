import { Link } from 'react-router-dom';
import { Brand } from '../NavBar/Navbar';

export default function Footer() {
  return <footer className="cc-public-footer">
    <div className="cc-shell">
      <Brand />
      <nav aria-label="Footer">
        <Link to="/about">About us</Link><Link to="/signup?role=Chef">Join as a chef</Link>
        <Link to="/premium">Membership</Link><Link to="/contact">Contact us</Link>
      </nav>
      <small>© {new Date().getFullYear()} ChefConnect</small>
    </div>
  </footer>;
}
