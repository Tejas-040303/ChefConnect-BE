import PublicForm from '../../Components/Comman/PublicForm';
import { Card } from '../../ui';
export default function Contact() {
  return <main id="main-content" tabIndex={-1} className="cc-shell cc-public cc-contact">
    <div><p className="cc-kicker">Contact</p><h1>Get in <em>touch.</em></h1>
      <p className="cc-lead">Ask about a booking, joining as a chef or using your account.</p>
      <p className="cc-caption">For booking questions, include your order number. Keep passwords and payment details private.</p>
    </div>
    <Card><PublicForm /></Card>
  </main>;
}
