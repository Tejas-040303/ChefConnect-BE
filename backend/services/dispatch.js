const mongoose = require('mongoose');
const clock = require('./visitClock');

const schema = new mongoose.Schema({
  state: { type: String, enum: ['scheduled', 'ready', 'travelling', 'arrived', 'verified', 'working', 'handover', 'accepted', 'review'] },
  serviceVersion: Number, reviewClosedAt: Date, startedAt: Date, handedOverAt: Date, acknowledgedAt: Date,
  workedSeconds: Number, concern: String, safetyChecked: Boolean,
  handover: { meal: Boolean, storage: Boolean, cleanup: Boolean },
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
  return { serviceVersion: 1, state: 'scheduled', revision: 0, start, opens: start - (capacity.travelMinutes + 30) * 60000,
    closes: start + duration * 3600000, events: [] };
}

// A pre-rollout order has no dispatch field. A flag change never unlocks a tracked visit.
const completion = { $or: [{ dispatch: { $exists: false } }, { 'dispatch.state': 'verified', 'dispatch.serviceVersion': { $exists: false } }] };
const serviceRules = {
  start: ['Chef', ['verified'], 'working'],
  handover: ['Chef', ['working'], 'handover'],
  acknowledge: ['Customer', ['handover'], 'accepted'],
  dispute: ['Customer', ['verified', 'working', 'handover'], 'review'],
  stop: ['Chef', ['verified', 'working', 'handover'], 'review'],
};
const rules = {
  ...serviceRules,
  missingChef: ['Customer', ['scheduled','ready','travelling'], 'review'],
  noAccess: ['Chef', ['arrived'], 'review'],
  ready: ['Customer', ['scheduled'], 'ready'],
  depart: ['Chef', ['ready'], 'travelling'],
  delay: ['Chef', ['ready', 'travelling'], null],
  arrive: ['Chef', ['travelling'], 'arrived'],
  verify: ['Customer', ['arrived'], 'verified'],
  report: ['Customer', ['scheduled','ready','travelling','arrived'], 'review'],
  blocked: ['Chef', ['scheduled','ready','travelling','arrived'], 'review'],
};

function transition(d, role, action, body, now, minutes) {
  const { RouteError } = require('./visitRoute');
  const [who, from, to] = rules[action];
  if (role !== who || !from.includes(d.state) || d.revision !== body.revision)
    throw new RouteError('Visit changed. Refresh before trying again.');
  if (action === 'missingChef' || action === 'noAccess') {
    const arrival = d.events.find(e => e.action === 'arrive');
    const baseline = action === 'missingChef' ? +d.start : Math.max(+d.start, +arrival?.at);
    if (!(now >= baseline + 15 * 60000) || body.contactAttempted !== true)
      throw new RouteError('Check the entrance, try contacting the other party and allow 15 minutes if safe.');
    d.concern = action;
  }
  if (Object.hasOwn(serviceRules, action)) {
    if (d.serviceVersion !== 1) throw new RouteError('This visit uses the original completion process.');
    if (action === 'start') {
      if (now < +d.start || now >= +d.closes) throw new RouteError('Start within the scheduled service window.');
      if (body.safetyChecked !== true) throw new RouteError('Confirm kitchen safety and the agreed menu.', 400);
      d.startedAt = new Date(now);
      d.safetyChecked = true;
    }
    if (action === 'handover') {
      if (!['meal','storage','cleanup'].every(k => body[k] === true))
        throw new RouteError('Complete all handover checks or report a problem.', 400);
      if (!(now > +d.startedAt)) throw new RouteError('Service must start before handover.');
      d.handover = { meal: true, storage: true, cleanup: true };
      d.handedOverAt = new Date(now);
      d.workedSeconds = Math.floor((now - d.startedAt) / 1000);
    }
    if (action === 'acknowledge') d.acknowledgedAt = new Date(now);
    if (to === 'review') {
      if (!['safety','incomplete','quality','access','other'].includes(body.concern))
        throw new RouteError('Select a reason for review.', 400);
      d.concern = body.concern;
      if (d.state === 'working') d.workedSeconds = Math.max(0, Math.floor((now - d.startedAt) / 1000));
    }
  } else if (to !== 'review' && (now >= d.closes || now < +d.opens - (action === 'ready' ? 86400000 : 0)))
    throw new RouteError('Outside the check-in window. Check the visit time or contact support.');
  const event = { at: new Date(now), role, action };
  if (action === 'delay') {
    const n = body.delayMinutes;
    if (!Number.isInteger(n) || n < 1 || n > 120 || d.events.length >= 15)
      throw new RouteError('Enter a delay of 1–120 minutes or contact support.', 400);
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
