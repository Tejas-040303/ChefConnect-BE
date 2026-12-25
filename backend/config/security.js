function securityConfig(env) {
  const production = env.NODE_ENV === 'production';
  const secret = env.JWT_SECRET?.trim();
  if (!secret || (production && Buffer.byteLength(secret) < 32)) {
    throw new Error('Set JWT_SECRET in backend/.env. Production requires at least 32 random bytes.');
  }
  const value = env.FRONTEND_URL || (production ? '' : 'http://localhost:3000');
  let url;
  try { url = new URL(value); } catch { throw new Error('Set FRONTEND_URL to the frontend origin'); }
  if (!['https:', 'http:'].includes(url.protocol) || (production && url.protocol !== 'https:') ||
      url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('FRONTEND_URL must be a single HTTP(S) origin. Production requires HTTPS.');
  }
  return { origin: url.origin };
}
module.exports = securityConfig;
