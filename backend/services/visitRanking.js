const Customer = require('../models/Customer/CustomerSchema');
const Review = require('../models/Chef/ReviewSchema');

const dayMs = 86400000;
const normalize = value => value.trim().toLowerCase();

function rank(candidates, preferences, now) {
  const preferred = new Set(preferences.map(normalize).filter(Boolean));
  const rows = candidates.map(({ id, specialties, reviews }) => {
    const match = specialties.some(name => preferred.has(normalize(name)));
    const ratings = reviews.filter(({ rating, createdAt }) =>
      Number.isInteger(rating) && rating >= 1 && rating <= 5 &&
      createdAt instanceof Date && +createdAt >= now - 180 * dayMs && +createdAt <= now);
    // Five neutral four-star observations reduce the effect of sparse reviews.
    const quality = (20 + ratings.reduce((sum, r) => sum + r.rating, 0)) / (5 + ratings.length);
    const reasons = [];
    if (match) reasons.push('Matches your cuisine preferences');
    if (quality >= 4.25 && ratings.length >= 3) reasons.push('Strong recent reviews');
    return { id, score: Math.round(100 * quality) + (match ? 50 : 0), reasons };
  });
  rows.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  const ordered = [];
  for (let i = 0; i < rows.length;) {
    let end = i + 1;
    while (end < rows.length && rows[end].score === rows[i].score) end++;
    const split = i + Math.floor(now / dayMs) % (end - i);
    ordered.push(...rows.slice(split, end), ...rows.slice(i, split));
    i = end;
  }
  return { ids: ordered.map(row => row.id),
    reasons: Object.fromEntries(ordered.map(row => [row.id, row.reasons])) };
}

async function recommend(customer, eligible) {
  const now = Date.now();
  const [profile, candidates] = await Promise.all([
    Customer.findById(customer).select('specialtiesPreferences').maxTimeMS(1000).lean(),
    Promise.all(eligible.map(async chef => ({
      id: String(chef._id), specialties: chef.specialties || [],
      reviews: await Review.find({ chef: chef._id, createdAt: {
        $gte: new Date(now - 180 * dayMs), $lte: new Date(now),
      } }).select('rating createdAt -_id').sort({ createdAt: -1, _id: -1 }).limit(30).maxTimeMS(1000).lean(),
    }))),
  ]);
  return rank(candidates, profile?.specialtiesPreferences || [], now);
}

module.exports = { rank, recommend };
