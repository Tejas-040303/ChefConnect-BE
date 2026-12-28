import { apiOrigin } from '../apiOrigin';
import React, { createContext, useContext, useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { jwtDecode } from 'jwt-decode';
import axios from 'axios';

const AuthContext = createContext();
export const useAuth = () => useContext(AuthContext);
const api = apiOrigin;

// Retire credentials left by the former persistent login.
localStorage.removeItem('token');
function clearSession() {
  sessionStorage.removeItem('token');
  localStorage.setItem('chefconnect:session-change', crypto.randomUUID());
  for (const key of ['token', 'role', 'user', 'resetToken']) localStorage.removeItem(key);
}

export function startSession(token, path) {
  clearSession();
  sessionStorage.setItem('token', token);
  window.location.replace(path);
}

export async function logout(event) {
  event?.preventDefault();
  try {
    await axios.post(api + '/comman/auth/logout');
  } catch (err) {
    if (err.response?.status !== 401) {
      window.alert('Could not end the session. Please retry.');
      return;
    }
  }
  clearSession();
  window.location.replace('/login');
}

// Never attach a user credential to unrelated services or the admin API.
function protectedRequest(config) {
  const url = new URL(config.url, window.location.origin);
  return url.origin === api && /^\/(chef|customer|api\/chat|api\/v2|comman\/auth\/(me|logout))(\/|$)/.test(url.pathname);
}
axios.interceptors.request.use(config => {
  const token = sessionStorage.getItem('token');
  if (token && protectedRequest(config)) config.headers.Authorization = 'Bearer ' + token;
  return config;
});
axios.interceptors.response.use(response => {
  if (protectedRequest(response.config) && /\/settings\/(password|delete-request)$/.test(response.config.url)) {
    clearSession();
    window.location.replace('/login');
  }
  return response;
}, error => {
  const config = error.config;
  if (error.response?.status === 401 && config && protectedRequest(config) &&
      config.headers.Authorization === 'Bearer ' + sessionStorage.getItem('token')) {
    clearSession();
    if (/^\/(chef|customer)(\/|$)/.test(window.location.pathname)) window.location.replace('/login');
  }
  return Promise.reject(error);
});

export function RoleRoute({ role, children }) {
  const { loading, user, error } = useAuth();
  if (loading) return <p>Checking your session…</p>;
  if (error) return <p>Could not check your session. Reload to retry.</p>;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== role) return <Navigate to={user.role === 'Chef' ? '/chef/' : '/customer/'} replace />;
  return children;
}

export function AuthProvider({ children }) {
  const [token] = useState(() => sessionStorage.getItem('token'));
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(token));
  const [error, setError] = useState(false);
  useEffect(() => {
    const sync = event => {
      if ((event.key === 'chefconnect:session-change' || event.key === null) && token) {
        sessionStorage.removeItem('token');
        window.location.reload();
      }
    };
    window.addEventListener('storage', sync);
    const controller = new AbortController();
    let timer;
    if (token) {
      axios.get(api + '/comman/auth/me', { signal: controller.signal }).then(({ data }) => {
        setUser(data);
        timer = setTimeout(() => {
          if (token === sessionStorage.getItem('token')) {
            clearSession();
            window.location.reload();
          }
        }, jwtDecode(token).exp * 1000 - Date.now());
      }).catch(err => {
        if (!controller.signal.aborted && err.response?.status !== 401) setError(true);
      }).finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    }
    return () => {
      controller.abort();
      clearTimeout(timer);
      window.removeEventListener('storage', sync);
    };
  }, [token]);

  return <AuthContext.Provider value={{ user, token: user ? token : null, loading, error, logout }}>
    {children}
  </AuthContext.Provider>;
}

export default AuthContext;
