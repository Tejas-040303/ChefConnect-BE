import { apiOrigin } from './apiOrigin';
import axios from 'axios';

const adminApi = axios.create({
  baseURL: apiOrigin + '/admin',
  withCredentials: true,
  headers: { 'X-Admin-Request': '1' },
});

adminApi.interceptors.request.use(config => {
  delete config.headers.Authorization;
  return config;
});
adminApi.interceptors.response.use(response => response, error => {
  if (error.response?.status === 401 && /^\/admin(\/|$)/.test(window.location.pathname)) {
    window.location.replace('/admin-login');
  }
  return Promise.reject(error);
});

export async function logoutAdmin() {
  try {
    await adminApi.post('/logout');
    window.location.replace('/admin-login');
  } catch (error) {
    if (error.response?.status !== 401) window.alert('Could not sign out. Please try again.');
  }
}

export default adminApi;
