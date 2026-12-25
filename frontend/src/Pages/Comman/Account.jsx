import React, { useState } from 'react';
import axios from 'axios';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { apiOrigin } from '../../apiOrigin';
import { startSession } from '../../contexts/AuthContext';
import { discovery } from '../../discovery';
import adminApi from '../../adminApi';
import { Field } from '../../ui';
import { AuthForm, Email, Role, Secret, guidance } from './Auth';

export default function Account({ admin, signup }) {
  const location = useLocation();
  return <Access key={location.pathname + location.search} admin={admin} signup={signup}
    intent={discovery(location.search)} message={location.state?.message} />;
}

function Access({ admin, signup, intent, message }) {
  const navigate = useNavigate();
  const [role, setRole] = useState(intent.role);
  const suffix = role === 'Chef' ? '?role=Chef' : intent.suffix;
  const action = signup ? 'Create account' : 'Sign in';

  async function submit(values) {
    if (signup && values.name.length < 3) return 'Enter at least three characters for your name.';
    if (signup && !admin && role === 'Chef' && !values.location) return 'Enter your location.';
    const path = signup ? '/signup' : '/login';
    if (admin) {
      const { data } = await adminApi.post(path, values);
      if (!data.success) return 'Check your admin details and try again.';
      if (signup) navigate('/admin-login', { replace: true, state: { message: 'Admin account created. Sign in to continue.' } });
      else navigate('/admin/', { replace: true });
      return;
    }
    const { data } = await axios.post(apiOrigin + '/comman/auth' + path, values);
    if (!data.success) return 'Check your account details and try again.';
    startSession(data.jwtToken, data.user.role === 'Chef'
      ? (signup ? '/chef/chef-profile' : '/chef/') : intent.destination);
  }

  return <AuthForm section={admin ? 'Administration' : 'ChefConnect'}
    title={signup ? (admin ? 'Create admin account' : 'Create your account') : 'Welcome back'}
    intro={admin ? (signup ? 'First-time setup requires your private registration key.' : 'Sign in to manage ChefConnect.')
      : intent.cuisine && role === 'Customer' ? 'Continue to explore ' + intent.cuisine + ' cuisine.' : null}
    action={action} submit={submit} message={message}
    footer={admin ? signup && <Link to="/admin-login">Go to admin sign in</Link> :
      signup ? <>Already a member? <Link to={'/login' + suffix}>Sign in</Link></>
        : <>New to ChefConnect? <Link to={'/signup' + suffix}>Sign up</Link>
          <div className="mt-3 text-sm"><Link to="/admin-login">Admin login</Link></div></>}>
    {!admin && <Role value={role} onChange={event => setRole(event.target.value)} />}
    {signup && <Field label="Full name" name="name" autoComplete="name" minLength={3} maxLength={100} required />}
    {signup && !admin && role === 'Chef' && <Field label="Location" name="location" autoComplete="address-level2" required />}
    <Email />
    <Secret autoComplete={signup ? 'new-password' : 'current-password'}
      minLength={signup ? (admin ? 12 : 8) : undefined}
      hint={signup && (admin ? 'Use at least 12 characters.' : guidance)} />
    {admin && signup && <Secret name="passkey" label="Registration key" autoComplete="off" />}
    {!signup && !admin && <Link to={'/forgot-password' + suffix}>Forgot password?</Link>}
  </AuthForm>;
}
