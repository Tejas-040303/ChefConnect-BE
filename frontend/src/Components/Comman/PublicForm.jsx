import { useState } from 'react';
import axios from 'axios';
import { apiOrigin } from '../../apiOrigin';
import { Button, Field, Notice } from '../../ui';

export default function PublicForm({ review = false }) {
  const [status, setStatus] = useState('');
  async function send(event) {
    event.preventDefault();
    if (status === 'sending') return;
    const data = Object.fromEntries(new FormData(event.currentTarget));
    for (const key of Object.keys(data)) data[key] = data[key].trim();
    if (Object.values(data).some(value => !value) || data.name.length < 2 ||
      (review ? data.review.length < 10 : data.phone.replace(/\D/g,'').length < 10)) {
      setStatus('invalid');
      return;
    }
    if (review) data.rating = Number(data.rating);
    setStatus('sending');
    try {
      await axios.post(apiOrigin + (review ? '/comman/userreviews' : '/contact/queries'), data);
      setStatus('sent');
    } catch { setStatus('failed'); }
  }
  if (status === 'sent') return <Notice tone="success">{review ? 'Thank you for reviewing ChefConnect.' : 'Your message has been sent. Thanks for getting in touch.'}</Notice>;
  return <form onSubmit={send} className="cc-stack">
    <Field label="Your name" name="name" autoComplete="name" minLength={2} maxLength={100} required />
    <Field label="Email" name="email" type="email" autoComplete="email" required />
    {review ? <>
      <Field as="select" label="Rating" name="rating" required defaultValue="">
        <option value="">Choose a rating</option>
        {[5,4,3,2,1].map(n => <option key={n} value={n}>{n} out of 5</option>)}
      </Field>
      <Field as="textarea" label="Your review" name="review" required minLength={10} maxLength={500} rows={4} hint="At least 10 characters" />
    </> : <>
      <div className="cc-pair">
        <Field name="phone" type="tel" label="Phone" autoComplete="tel" hint="At least 10 digits" required pattern="[+]?[0-9 \-]{10,}" />
        <Field as="select" label="I am a" name="role" required>
          <option>Customer</option><option>Chef</option><option value="Anonymous">Visitor</option>
        </Field>
      </div>
      <Field label="Subject" name="subject" required maxLength={160} />
      <Field as="textarea" label="Message" name="query" rows={4} required maxLength={5000} />
    </>}
    {status === 'invalid' && <Notice tone="danger">Check your name and all required fields, including the minimum lengths.</Notice>}
    {status === 'failed' && <Notice tone="danger">We couldn’t send this. Check your details and try again.</Notice>}
    <Button type="submit" busy={status === 'sending'}>{status === 'sending' ? 'Sending…' : review ? 'Submit review' : 'Send message'}</Button>
  </form>;
}
