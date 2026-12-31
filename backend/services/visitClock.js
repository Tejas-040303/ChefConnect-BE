// selectedDate is a local day label stored at UTC midnight.
// Historical bookings without a snapshot were made when all visits used IST.
const legacyZone = 'Asia/Kolkata';
const zone = () => process.env.BOOKING_TIME_ZONE ?? legacyZone;
const formats = new Map();
function format(name) {
  if (!formats.has(name)) formats.set(name, new Intl.DateTimeFormat('sv-SE', {
    timeZone: name, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }));
  return formats.get(name);
}

function instant(day, time, name = zone()) {
  if (day instanceof Date) day = day.toISOString().slice(0, 10);
  const wall = day + 'T' + String(time).padStart(5, '0');
  const target = Date.parse(wall + ':00Z');
  if (!Number.isFinite(target)) return NaN;
  const local = ms => format(name).format(ms).replace(' ', 'T');
  // Try both sides of a clock transition. Reject missing and repeated times.
  const matches = new Set();
  for (const delta of [-86400000, 0, 86400000]) {
    const sample = target + delta;
    const candidate = target + sample - Date.parse(local(sample) + ':00Z');
    if (local(candidate) === wall) matches.add(candidate);
  }
  return matches.size === 1 ? [...matches][0] : NaN;
}
module.exports = { instant, zone, legacyZone, validate: () => format(zone()) };
