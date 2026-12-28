const test = require('node:test');
const assert = require('node:assert/strict');
const { searchLimit, shareRoutes } = require('../services/discoveryLimits');

test('overdue discovery retains its slot until cleanup, then allows retries', async () => {
  const run = searchLimit(1, 20);
  const gate = Promise.withResolvers();
  let signal;
  const search = run(s => { signal = s; return gate.promise; });
  await assert.rejects(run(() => 'extra'), /busy/);
  await assert.rejects(search, /timeout/);
  assert.ok(signal.aborted);
  await assert.rejects(run(() => 'still running'), /busy/);
  gate.resolve();
  await new Promise(resolve => setImmediate(resolve));
  await assert.rejects(run(() => { throw Error('offline'); }), /offline/);
  assert.equal(await run(() => 'recovered'), 'recovered');
});

test('only concurrent identical directed routes share a call and errors are never cached', async () => {
  const a = [73, 18], b = [74, 19];
  let calls = 0;
  const route = shareRoutes(async () => {
    if (++calls === 1) throw Error('offline');
    return calls;
  });
  assert.equal(shareRoutes(null), null);
  const errors = await Promise.allSettled([route(a,b), route([...a],b)]);
  assert.ok(errors.every(r => r.status === 'rejected'));
  assert.equal(calls, 1);
  assert.deepEqual(await Promise.all([route(a,b), route(b,a), route(a,b)]), [2,3,2]);
  assert.equal(await route(a,b), 4);
});
