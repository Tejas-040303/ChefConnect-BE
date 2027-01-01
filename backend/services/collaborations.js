const mongoose = require('mongoose');
const Chef = require('../models/Chef/ChefSchema');
const identity = require('./professionals');
const routes = require('./visitRoute');
const { validLimits } = require('./travel');
const { ObjectId } = mongoose.Schema.Types;
const member = { _id: false, chef: ObjectId, professional: ObjectId };
const schema = new mongoose.Schema({
  name: { type: String, required: true, maxlength: 60 },
  leader: { type: ObjectId, required: true },
  members: [member],
  invites: [{ ...member, expires: Date }],
  listed: { type: Boolean, default: false },
  archived: { type: Boolean, default: false },
  revision: { type: Number, default: 0 },
  // Only publication changes the offer token. Inviting someone cannot
  // silently add them to an offer or invalidate the existing roster.
  edition: { type: Number, default: 0 },
  reservations: { type: Number, default: 0 },
}, { timestamps: true });
schema.index({ 'members.chef': 1, archived: 1 });
schema.index({ 'invites.chef': 1, archived: 1 });
schema.index({ listed: 1, archived: 1 });
schema.index({ leader: 1, name: 1 }, { unique: true, partialFilterExpression: { archived: false } });
const Group = mongoose.model('ChefCollaboration', schema);
const fail = (message, status = 409) => { throw new routes.RouteError(message, status); };
const validId = value => typeof value === 'string' && /^[a-f0-9]{24}$/.test(value);
const same = (a, b) => String(a) === String(b);
const contains = (list, who) => list.some(m => same(m.chef, who));
const current = (invites, now) => invites.filter(i => i.expires > now);
const candidates = { status: 'active', isVerified: true };

function mode() {
  const value = process.env.CHEF_COLLABORATIONS ?? 'off';
  if (value === 'off') return value;
  if (!['manage', 'enforce'].includes(value) || identity.mode() !== 'enforce' ||
      (value === 'enforce' && !routes.config()))
    throw Error('Chef collaborations require enforced identity and, for booking, enforced travel.');
  return value;
}

async function directory(ids, session = null, checkTravel = false) {
  const accounts = await Chef.find({ _id: { $in: ids } }).select('name isAvailable isVerified status schedule')
    .session(session).lean();
  const people = await mongoose.model('Professional').find({ primary: { $in: ids },
    suspended: false, expiresAt: { $gt: new Date() } }).select('primary').session(session).lean();
  const verified = new Map(people.map(p => [String(p.primary), p._id]));
  if (checkTravel) {
    // Only the readiness flag is needed here. Keep addresses and coordinates private.
    const bases = await mongoose.model('PrivateLocation').find({ _id: { $in: ids },
      'location.purpose': 'operating_base', 'location.point.type': 'Point' })
      .select('location.travel').session(session).lean();
    const ready = new Set(bases.filter(b => validLimits(b.location.travel)).map(b => String(b._id)));
    for (const c of accounts) c.travelReady = ready.has(String(c._id));
  }
  return new Map(accounts.map(c => [String(c._id), { ...c,
    professional: c.isVerified && c.status === 'active' ? verified.get(String(c._id)) : null }]));
}

function sharedSlots(chefs) {
  const minutes = time => Number(time.split(':')[0]) * 60 + Number(time.split(':')[1]);
  const slots = [];
  for (const day of chefs[0]?.schedule || []) {
    if (!day.isWorking) continue;
    for (const { startTime, endTime } of day.slots) {
      if (minutes(endTime) - minutes(startTime) >= 120 &&
          chefs.every(c => c.schedule.some(d => d.isWorking && d.day === day.day &&
            d.slots.some(s => s.startTime === startTime && s.endTime === endTime && s.maxOrders > 0))))
        slots.push({ day: day.day, startTime, endTime });
    }
  }
  return slots;
}

function availability(group, accounts) {
  if (group.members.length < 2) return { issue: 'Invite another chef to join your team.' };
  const chefs = group.members.map(m => accounts.get(String(m.chef)));
  if (chefs.some((c, i) => !c?.isAvailable || !c.professional || !same(c.professional, group.members[i].professional)))
    return { issue: 'Each member must be verified and available for orders.' };
  if (chefs.some(c => c.travelReady === false))
    return { issue: 'Each member must save a base and travel limits in Settings.' };
  const slots = sharedSlots(chefs);
  return slots.length ? { slots } : { issue: 'Set matching shifts of at least two hours on every member’s schedule.' };
}

async function dashboard(actor) {
  const now = new Date();
  const groups = await Group.find({ archived: false, $or: [{ 'members.chef': actor },
    { invites: { $elemMatch: { chef: actor, expires: { $gt: now } } } }] }).sort({ createdAt: -1 }).lean();
  const accounts = await directory([actor, ...groups.flatMap(g => [...g.members, ...g.invites].map(m => m.chef))],
    null, mode() === 'enforce');
  const person = m => ({ id: m.chef, name: accounts.get(String(m.chef))?.name || 'Unavailable chef' });
  return { eligible: !!accounts.get(String(actor))?.professional, teams: groups.map(g => {
    const leader = same(g.leader, actor);
    const invited = !contains(g.members, actor);
    return { id: g._id, name: g.name, revision: g.revision, leader, invited, listed: g.listed,
      members: g.members.map(m => ({ ...person(m), lead: same(m.chef, g.leader) })),
      ...(invited ? { expires: g.invites.find(i => same(i.chef, actor)).expires } : {}),
      ...(leader ? { ...availability(g, accounts),
        invites: current(g.invites, now).map(i => ({ ...person(i), expires: i.expires })) } : {}) };
  }) };
}

async function search(actor, query) {
  if (typeof query !== 'string' || query.trim().length < 2 || query.length > 60)
    fail('Enter 2–60 characters of a chef’s name.', 400);
  if (!(await directory([actor])).get(String(actor))?.professional) fail('Verification required.', 403);
  const prefix = query.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const ids = await identity.discoveryFilter();
  const chefs = await Chef.find({ ...candidates, _id: { ...ids._id, $ne: actor },
    name: { $regex: '^' + prefix, $options: 'i' } }).select('name specialties').sort({ name: 1, _id: 1 }).limit(10).lean();
  return chefs.map(c => ({ id: c._id, name: c.name, specialties: c.specialties || [] }));
}

async function create(actor, name) {
  if (typeof name !== 'string' || !/^[\p{L}\p{N}][\p{L}\p{M}\p{N} &'’.-]{1,59}$/u.test(name.trim()))
    fail('Use 2–60 characters and start with a letter or number.', 400);
  const professional = (await directory([actor])).get(String(actor))?.professional;
  if (!professional) fail('A verified chef and approved professional identity are required.', 403);
  return Group.create({ name: name.trim().replace(/ +/g, ' '), leader: actor, members: [{ chef: actor, professional }] });
}

async function change(id, actor, action, { revision, chef }) {
  if (!validId(id) || !Number.isSafeInteger(revision) || revision < 0 ||
      (['invite', 'revoke', 'remove'].includes(action) && !validId(chef))) fail('Invalid request.', 400);
  return mongoose.connection.transaction(async session => {
    const g = await Group.findOne({ _id: id, archived: false }).session(session);
    const now = new Date();
    if (!g || !(contains(g.members, actor) || contains(g.invites, actor))) fail('Team unavailable.', 404);
    if (revision !== g.revision) fail('Team changed. Refresh and review the members.');
    const recipients = [...g.members, ...g.invites].map(m => m.chef);
    g.invites = current(g.invites, now);
    const lead = same(g.leader, actor);
    if (action === 'leave' || action === 'remove') {
      const target = action === 'leave' ? actor : chef;
      if ((action === 'remove' && !lead) || same(target, g.leader) || !contains(g.members, target))
        fail('Only the lead can remove another member. Leads can archive the team.', 403);
      g.members = g.members.filter(m => !same(m.chef, target));
      g.listed = false;
    } else if (['accept', 'decline', 'revoke'].includes(action)) {
      if (action === 'revoke' && !lead) fail('Only the lead can withdraw an invitation.', 403);
      const who = action === 'revoke' ? chef : actor;
      const invite = g.invites.find(i => same(i.chef, who));
      if (!invite) fail('This invitation has expired or was withdrawn.');
      if (action === 'accept') {
        const accounts = await directory([actor, g.leader], session);
        if (!same(accounts.get(String(actor))?.professional, invite.professional) ||
            !same(accounts.get(String(g.leader))?.professional, g.members[0].professional) ||
            g.members.length >= 5 || g.members.some(m => same(m.professional, invite.professional)))
          fail('Check your verification and the available places.');
        g.members.push({ chef: actor, professional: invite.professional });
        g.listed = false;
      }
      g.invites = g.invites.filter(i => !same(i.chef, who));
    } else {
      if (!lead) fail('Only the team lead can do that.', 403);
      if (action === 'invite') {
        if (contains(g.members, chef) || contains(g.invites, chef) || g.members.length + g.invites.length >= 5)
          fail('Already on the team, invited or no places left.');
        const accounts = await directory([actor, chef], session);
        const professional = accounts.get(chef)?.professional;
        if (!professional || !same(accounts.get(String(actor))?.professional, g.members[0].professional))
          fail('Both chefs must be verified.');
        g.invites.push({ chef, professional, expires: new Date(+now + 7 * 86400000) });
        recipients.push(chef);
      } else if (action === 'publish') {
        if (mode() !== 'enforce' || g.listed) fail('Publishing is unavailable.');
        const check = availability(g, await directory(g.members.map(m => m.chef), session, true));
        if (check.issue) fail(check.issue);
        g.listed = true;
        g.edition++;
      } else if (action === 'pause' || action === 'archive') {
        g.listed = false;
        if (action === 'archive') { g.archived = true; g.invites = []; }
      } else fail('Unknown team action.', 400);
    }
    g.revision++;
    await g.save({ session });
    return recipients;
  });
}

async function offers() {
  if (mode() !== 'enforce') return [];
  const groups = await Group.find({ listed: true, archived: false }).sort({ name: 1, _id: 1 }).lean();
  if (!groups.length) return [];
  const accounts = await directory(groups.flatMap(g => g.members.map(m => m.chef)), null, true);
  return groups.flatMap(g => {
    const { slots } = availability(g, accounts);
    return slots ? [{ roster: g._id + ':' + g.edition, name: g.name, slots,
      names: g.members.map(m => accounts.get(String(m.chef)).name) }] : [];
  });
}

async function resolve(token, session) {
  if (mode() !== 'enforce' || typeof token !== 'string' || !/^[a-f0-9]{24}:[1-9]\d{0,14}$/.test(token))
    fail('Team unavailable. Refresh to choose again.');
  const [id, edition] = token.split(':');
  const scope = { _id: id, listed: true, archived: false, edition: Number(edition) };
  // This write serializes a reservation against a membership edit or pause.
  const group = session ? await Group.findOneAndUpdate(scope, { $inc: { reservations: 1 } }, { session }).lean()
    : await Group.findOne(scope).lean();
  if (!group || group.members.length < 2 || group.members.length > 5) fail('The team changed. Refresh and choose again.');
  return group;
}

module.exports = { mode, dashboard, search, create, change, offers, resolve, sharedSlots };
