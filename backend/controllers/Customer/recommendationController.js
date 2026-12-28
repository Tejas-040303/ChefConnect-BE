const Customer = require('../../models/Customer/CustomerSchema');
const Chef = require('../../models/Chef/ChefSchema');
const Order = require('../../models/Chef/OrderSchema');
const identity = require('../../services/professionals');

const paid = { status: 'Completed', isPaid: true, paymentStatus: 'Completed' };

// Keep the general directory's collaborative signal separate from visit eligibility.
async function history(customer) {
  const read = (filter, limit) => Order.find({ ...filter, ...paid })
    .select('customer chef -_id').sort({ orderDate: -1, _id: -1 }).limit(limit).maxTimeMS(1500).lean();
  const own = await read({ customer }, 50);
  if (!own.length) return [];
  const shared = await read({ chef: { $in: own.map(o => o.chef) }, customer: { $ne: customer } }, 150);
  const peers = [...new Set(shared.map(o => String(o.customer)))].slice(0, 30);
  if (!peers.length) return own;
  return own.concat(await read({ customer: { $in: peers } }, 500));
}

function collaborativeScores(customer, orders) {
  const profiles = new Map();
  for (const order of orders) {
    const user = String(order.customer);
    const chef = String(order.chef);
    if (!profiles.has(user)) profiles.set(user, new Map());
    const profile = profiles.get(user);
    profile.set(chef, (profile.get(chef) || 0) + 1);
  }
  const own = profiles.get(String(customer));
  const scores = new Map();
  if (!own) return scores;
  const norm = profile => Math.hypot(...profile.values());
  for (const peer of profiles.values()) {
    if (peer === own) continue;
    let dot = 0;
    for (const [chef, count] of peer) dot += count * (own.get(chef) || 0);
    const weight = dot / (norm(own) * norm(peer));
    if (!weight) continue;
    for (const [chef, count] of peer) {
      if (!own.has(chef)) scores.set(chef, (scores.get(chef) || 0) + weight * count);
    }
  }
  return scores;
}

async function getRecommendedChefs(req, res) {
  try {
    const customer = req.user._id;
    const [profile, eligibility, orders] = await Promise.all([
      Customer.findById(customer).select('specialtiesPreferences').lean(),
      identity.discoveryFilter(),
      history(customer).catch(() => []),
    ]);
    const prefs = profile?.specialtiesPreferences || [];
    const chefs = await Chef.find({ ...eligibility, isVerified: true, isAvailable: true, status: 'active' })
      .select('name location specialties averageRating reviewCount minimumOrder profileImage experience')
      .maxTimeMS(1500).lean();
    const scores = collaborativeScores(customer, orders);
    const ranked = chefs.map(chef => {
      const matches = (chef.specialties || []).filter(s => prefs.includes(s)).length;
      const fallback = (chef.averageRating || 0) * 0.1 + (chef.experience || 0) * 0.02 +
        0.3 * matches / Math.max(1, prefs.length);
      return { chef, fallback, score: scores.get(String(chef._id)) || 0 };
    });
    ranked.sort((a, b) => b.score - a.score || b.fallback - a.fallback ||
      String(a.chef._id).localeCompare(String(b.chef._id)));
    return res.status(200).json(ranked.slice(0, 3).map(({ chef }) => ({
      _id: chef._id, name: chef.name, location: chef.location, specialty: (chef.specialties || []).join(', '),
      averageRating: chef.averageRating ?? 0, reviewCount: chef.reviewCount ?? 0,
      minimumOrder: chef.minimumOrder, img: chef.profileImage || '/default-chef.jpg', isRecommended: true,
    })));
  } catch {
    return res.status(500).json({ success: false, message: 'Error fetching chef recommendations' });
  }
}

module.exports = { getRecommendedChefs };
