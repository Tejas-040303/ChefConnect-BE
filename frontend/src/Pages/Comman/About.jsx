import { Link } from 'react-router-dom';
import Team from '../../Components/Comman/About/Team';
import table from '../../assets/table.webp';
export default function About() {
  return <main id="main-content" tabIndex={-1} className="cc-public cc-shell">
    <section className="cc-contact">
      <div><p className="cc-kicker">About ChefConnect</p><h1>Meet the people <em>behind the food.</em></h1>
        <p className="cc-lead">Home chefs set their menus, prices and cooking hours. Customers can compare their options and talk directly with the person preparing their meal.</p>
        <Link className="cc-button" to="/signup?role=Chef">Join as a chef</Link>
      </div>
      <img className="cc-photo" src={table} alt="A shared spread of paneer, rice and naan" />
    </section>
    <Team />
  </main>;
}
