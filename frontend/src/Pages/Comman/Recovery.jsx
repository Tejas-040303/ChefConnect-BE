import React, { useState } from 'react';
import axios from 'axios';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { apiOrigin } from '../../apiOrigin';
import { discovery } from '../../discovery';
import { Field } from '../../ui';
import { AuthForm, Email, Role, Secret, guidance } from './Auth';

const endpoint = apiOrigin + '/comman/auth/';
export default function Recovery() {
  const { token } = useParams();
  const { search } = useLocation();
  return <Steps key={token || search} link={token} intent={discovery(search)} />;
}

function Steps({ link, intent }) {
  const [email, setEmail] = useState('');
  const [token, setToken] = useState(link);
  const navigate = useNavigate();
  const suffix = intent.role === 'Chef' ? '?role=Chef' : intent.suffix;
  const login = '/login' + suffix;
  const restart = link ? <Link to="/forgot-password">Request a new link</Link> :
    <button type="button" onClick={() => { setEmail(''); setToken(null); }}>Request another code</button>;

  if (token && /^[a-f0-9]{64}$/.test(token)) {
    async function reset({ password, confirmation }) {
      if (password !== confirmation) return 'Passwords do not match.';
      const { data } = await axios.post(endpoint + 'reset-password', { token, password });
      if (!data.success) return 'Request a new reset link and try again.';
      navigate(login, { replace: true, state: { message: 'Password updated. Sign in with your new password.' } });
    }
    return <AuthForm key="reset" section="Account recovery" title="Choose a new password"
      submit={reset} action="Update password" footer={restart}>
      <Secret label="New password" minLength={8} autoComplete="new-password" hint={guidance} />
      <Secret name="confirmation" label="Confirm password" autoComplete="new-password" />
    </AuthForm>;
  }
  if (email) {
    async function verify({ otp }) {
      const { data } = await axios.post(endpoint + 'verify-otp', { email, otp });
      if (!data.tempToken) return 'Check your code and try again.';
      setToken(data.tempToken);
    }
    return <AuthForm key="verify" section="Account recovery" title="Check your inbox"
      intro={'If your account is eligible, enter the code sent to ' + email + ' or open the link in the email within 10 minutes.'}
      submit={verify} action="Verify code" footer={restart}>
      <Field label="Six-digit code" name="otp" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" required />
    </AuthForm>;
  }
  async function request(values) {
    await axios.post(endpoint + 'forgot-password', values);
    setToken(null);
    setEmail(values.email);
  }
  return <AuthForm key="request" section="Account recovery" title="Forgot your password?"
    intro={link ? 'This link is invalid. Request a new code below.' : 'Enter your account details to receive a reset code and link.'}
    submit={request} action="Send reset code" footer={<Link to={login}>Back to sign in</Link>}>
    <Role value={intent.role} /><Email />
  </AuthForm>;
}
