const test = require('node:test');
const assert = require('node:assert/strict');
const { transition } = require('../services/dispatch');

for (const [action, role, state, base] of [['missingChef','Customer','travelling',0], ['noAccess','Chef','arrived',600000]]) {
  test(action + ' requires contact and a full grace period, then flags review only', () => {
    const visit = { state, revision: 2, start: new Date(0), events: [{ action: 'arrive', at: new Date(600000) }] };
    const act = (now, contactAttempted) => transition(visit, role, action, { revision: 2, contactAttempted }, now);
    assert.throws(() => act(base + 899999, true), /contact/);
    assert.throws(() => act(base + 900000, false), /contact/);
    assert.equal(act(base + 900000, true).state, 'review');
    assert.equal(visit.concern, action);
  });
}
