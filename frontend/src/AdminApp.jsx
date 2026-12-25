import React, { useEffect, useState } from 'react';
import AdminHome from './Pages/Admin/AdminHome';
import adminApi from './adminApi';

export default function AdminApp() {
  const [status, setStatus] = useState('checking');
  useEffect(() => {
    localStorage.removeItem('adminToken');
    const controller = new AbortController();
    adminApi.get('/dashboard', { signal: controller.signal })
      .then(() => setStatus('ready'))
      .catch(() => {
        if (!controller.signal.aborted) setStatus('error');
      });
    return () => controller.abort();
  }, []);

  if (status === 'checking') return <p>Checking admin session…</p>;
  if (status === 'error') return <p>Unable to verify admin access. Reload to retry.</p>;
  return <AdminHome />;
}
