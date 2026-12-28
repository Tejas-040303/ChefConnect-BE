const { createHash } = require('node:crypto');

const pageSize = 5;
const maxPool = 5000;
const cursor = /^v1\.([1-9]\d{0,3})\.([0-9a-f]{32})$/;
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');

// Rotate a stable pool by one position each UTC day. Stagger customers so
// the first group is not identical for everyone on a given day.
function windowFor(ids, customer, day, scope, after) {
  const offset = after ? Number(cursor.exec(after)?.[1]) : 0;
  if (after && (!offset || offset % pageSize || offset >= ids.length)) return null;
  if (!ids.length) return { ids: [], next: null };
  const seed = parseInt(digest(customer).slice(0, 8), 16);
  const start = (seed + day) % ids.length;
  const token = n => 'v1.' + n + '.' + digest([customer, day, scope, ids, n]).slice(0, 32);
  if (after && token(offset) !== after) return null;
  const group = Array.from({ length: Math.min(pageSize, ids.length - offset) },
    (_, i) => ids[(start + offset + i) % ids.length]);
  return { ids: group, next: offset + pageSize < ids.length ? token(offset + pageSize) : null };
}

module.exports = { windowFor, pageSize, maxPool, cursor };
