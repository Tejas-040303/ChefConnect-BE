const mongoose = require('mongoose');
const clock = require('./visitClock');

const schema = new mongoose.Schema({
  state: { type: String, enum: ['scheduled', 'ready', 'travelling', 'arrived', 'verified', 'review'] },
  revision: Number, start: Date, opens: Date, closes: Date, eta: Date, delayMinutes: Number,
  events: [{ _id: false, action: String, role: String, at: Date, delayMinutes: Number }],
}, { _id: false });

function enabled() {
  const mode = process.env.VISIT_DISPATCH ?? 'off';
  if (mode === 'off') return false;
  if (mode !== 'enforce' || !require('./visitRoute').config()) throw Error('VISIT_DISPATCH requires enforced travel');
  return true;
}
function initial(day, slot, duration, capacity) {
  if (!enabled()) return undefined;
  const start = clock.instant(day, slot.startTime, capacity.timeZone);
  return { state: 'scheduled', revision: 0, start, opens: start - (capacity.travelMinutes + 30) * 60000,
    closes: start + duration * 3600000, events: [] };
}

// A pre-rollout order has no dispatch field. A flag change never unlocks a tracked visit.
const completion = { $or: [{ dispatch: { $exists: false } }, { 'dispatch.state': 'verified' }] };
const rules = {
  ready: ['Customer', ['scheduled'], 'ready'],
  depart: ['Chef', ['ready'], 'travelling'],
  delay: ['Chef', ['ready', 'travelling'], null],
  arrive: ['Chef', ['travelling'], 'arrived'],
  verify: ['Customer', ['arrived'], 'verified'],
  report: ['Customer', ['scheduled','ready','travelling','arrived'], 'review'],
  blocked: ['Chef', ['scheduled','ready','travelling','arrived'], 'review'],
};

function transition(d, role, action, body, now, minutes) {
  const [who, from, to] = rules[action];
  if (role !== who || !from.includes(d.state) || d.revision !== body.revision)
    throw new (require('./visitRoute').RouteError)('Visit changed. Refresh before trying again.');
  if (to !== 'review' && (now >= d.closes || now < +d.opens - (action === 'ready' ? 86400000 : 0)))
    throw new (require('./visitRoute').RouteError)('Outside the check-in window. Check the visit time or contact support.');
  const event = { at: new Date(now), role, action };
  if (action === 'delay') {
    const n = body.delayMinutes;
    if (!Number.isInteger(n) || n < 1 || n > 120 || d.events.length >= 15)
      throw new (require('./visitRoute').RouteError)('Enter a delay of 1–120 minutes or contact support.', 400);
    event.delayMinutes = d.delayMinutes = n;
    d.eta = new Date(Math.max(now, +d.start) + n * 60000);
  }
  if (action === 'depart') d.eta = new Date(Math.max(now + minutes * 60000, +d.eta || 0));
  d.events.push(event);
  d.state = to || d.state;
  d.revision++;
  return d;
}
module.exports = { schema, enabled, initial, completion, rules, transition, now: () => Date.now() };
