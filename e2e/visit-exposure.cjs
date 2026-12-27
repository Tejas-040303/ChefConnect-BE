const { rank } = require('../backend/services/visitRanking');
const { windowFor, pageSize } = require('../backend/services/visitExposure');

function evaluate(balanced, mixed = false) {
  const days = 30;
  const pool = Array.from({ length: 15 }, (_, i) => String(i).padStart(2, '0'));
  const counts = pool.map(() => ({ firstGroup: 0, firstPlace: 0 }));
  let missedPreferences = 0;
  for (let day = 0; day < days; day++) {
    const ids = balanced ? windowFor(pool, 'demo', day, []).ids : pool.slice(0, pageSize);
    const rows = ids.map(id => ({ id, specialties: mixed && Number(id) % 3 === 0 ? ['Indian'] : [], reviews: [] }));
    const ranked = rank(rows, ['Indian'], day * 86400000, balanced);
    for (const id of ids) counts[Number(id)].firstGroup++;
    counts[Number(ranked.ids[0])].firstPlace++;
    if (mixed && Number(ranked.ids[0]) % 3 !== 0) missedPreferences++;
  }
  const range = key => {
    const values = counts.map(row => row[key]);
    return { reached: values.filter(Boolean).length, min: Math.min(...values), max: Math.max(...values) };
  };
  return { firstGroup: range('firstGroup'), firstPlace: range('firstPlace'), missedPreferences };
}

function report() {
  const fs = require('node:fs');
  const folder = require('node:path').join(__dirname, 'reports');
  const lines = ['ChefConnect synthetic ranking evaluation', '',
    '15 eligible chefs, one customer, one first-group search per day for 30 days.',
    'Counts are simulated placements, not impressions or bookings.',
    'Mixed pool has one matching cuisine in every three profiles. No reviews.', ''];
  for (const mixed of [false, true]) {
    for (const balanced of [false, true]) {
      const { firstGroup, firstPlace, missedPreferences } = evaluate(balanced, mixed);
      lines.push((mixed ? 'Mixed cuisines' : 'Equal scores') + ' / ' + (balanced ? '4.8' : '4.7'));
      for (const [label, row] of [['First group', firstGroup], ['First place', firstPlace]])
        lines.push(label + ' reached ' + row.reached + '/15 chefs, range ' + row.min + '-' + row.max + ' turns per chef');
      if (mixed) lines.push('Missed first-place cuisine matches ' + missedPreferences + '/30');
      lines.push('');
    }
  }
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(folder + '/visit-exposure.txt', lines.join('\n'));
  console.log(lines.join('\n'));
}

if (require.main === module) report();
module.exports = { evaluate, report };
