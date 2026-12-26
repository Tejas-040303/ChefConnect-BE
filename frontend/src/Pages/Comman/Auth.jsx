import React, { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Button, Card, Field, Heading, Notice } from '../../ui';
import kitchen from '../../assets/kitchen.webp';
import './auth.css';

export function AuthForm({ section, title, intro, action, submit, children, footer, message }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function send(event) {
    event.preventDefault();
    if (busy) return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    for (const key of ['email', 'name', 'location']) {
      if (key in values) values[key] = values[key].trim();
    }
    setBusy(true);
    setError('');
    try {
      setError(await submit(values) || '');
    } catch (err) {
      const status = err.response?.status;
      setError(status === 429 ? 'Too many attempts. Please try again later.'
        : !status || status >= 500 ? 'Unable to connect. Please try again.'
        : err.response.data?.message || 'Check your details and try again.');
    } finally {
      setBusy(false);
    }
  }
  return <main id="main-content" tabIndex={-1} className="cc-auth">
    <Card className="auth-panel">
      <img loading="lazy" decoding="async" src={kitchen} alt="" />
      <div className="auth-content cc-stack">
        <header>
          <p>{section}</p>
          <Heading as="h1">{title}</Heading>
          {intro && <div>{intro}</div>}
        </header>
        <form onSubmit={send} className="cc-stack">
          <fieldset disabled={busy} className="cc-stack">{children}</fieldset>
          {error ? <Notice tone="danger">{error}</Notice> :
            message && <Notice tone="success">{message}</Notice>}
          <Button busy={busy} type="submit">{busy ? 'Please wait…' : action}</Button>
        </form>
        {footer && <div className="auth-footer">{footer}</div>}
      </div>
    </Card>
  </main>;
}

export function Role({ value, onChange }) {
  return <Field as="select" label="Account type" name="role" required defaultValue={value} onChange={onChange}>
    <option value="" disabled>Choose an account type</option>
    <option>Customer</option><option>Chef</option>
  </Field>;
}

export function Email() {
  return <Field label="Email" name="email" type="email" autoComplete="email" required />;
}

export const guidance = 'Use at least 8 characters with uppercase, lowercase and a special character.';

export function Secret({ label = 'Password', name = 'password', ...props }) {
  const [visible, show] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  return <div className="auth-secret">
    <Field label={label} name={name} type={visible ? 'text' : 'password'} required {...props} />
    <button type="button" aria-label={(visible ? 'Hide ' : 'Show ') + label.toLowerCase()}
      onClick={() => show(!visible)}><Icon aria-hidden size={19} /></button>
  </div>;
}
