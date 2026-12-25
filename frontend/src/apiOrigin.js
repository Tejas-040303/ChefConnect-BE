const url = new URL(import.meta.env.VITE_API_ORIGIN || 'http://localhost:8080');
if (!['http:', 'https:'].includes(url.protocol) || url.pathname !== '/' || url.search ||
    url.hash || url.username || url.password ||
    (url.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) {
  throw new Error('Set VITE_API_ORIGIN to an HTTPS origin or a local development server.');
}
export const apiOrigin = url.origin;
export const socketOrigin = url.origin.replace(/^http/, 'ws');
