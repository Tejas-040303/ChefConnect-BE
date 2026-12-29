const { coordinatesValid } = require('./geocoding');
const { createCatalog } = require('./marketplace');

const positive = n => Number.isSafeInteger(n) && n > 0 && n <= 1000000;
const services = ['home_visit', 'recurring_home', 'meal_delivery'];
const box = b => Array.isArray(b) && b.length === 4 && coordinatesValid(b[0], b[1]) &&
  coordinatesValid(b[2], b[3]) && b[0] !== b[2] && b[1] < b[3];

function policy(env) {
  if (env.TRAVEL_PREVIEW !== 'true' || env.PRIVATE_LOCATIONS !== 'true') return null;
  const catalog = createCatalog(env);
  try {
    const zones = JSON.parse(env.TRAVEL_ZONES);
    if (!catalog || !Array.isArray(zones) || !zones.length) return null;
    const seen = new Set();
    for (const z of zones) {
      const allowed = catalog(z.region)?.services.map(s => s.id);
      if (!allowed || seen.has(z.region) || !positive(z.version) ||
          !Array.isArray(z.areas) || !z.areas.length || !z.areas.every(box) ||
          !Array.isArray(z.exclude) || !z.exclude.every(box) ||
          !positive(z.maxKm) || !positive(z.maxMinutes) || !positive(z.bufferMinutes) ||
          !positive(z.maxSnapMeters) || !positive(z.priority) || typeof z.closed !== 'boolean' ||
          Object.keys(z).some(key => !['region','version','areas','exclude','maxKm','maxMinutes',
            'bufferMinutes','maxSnapMeters','priority','closed'].includes(key))) return null;
      seen.add(z.region);
      z.services = allowed;
    }
    return zones;
  } catch { return null; }
}

// Inclusive bounds. A west value greater than east spans the date line.
function inside([x,y], [west,south,east,north]) {
  const within = lon => west < east ? lon >= west && lon <= east : lon >= west || lon <= east;
  return y >= south && y <= north && (within(x) || (Math.abs(x) === 180 && within(-x)));
}

function area(zones, point, service) {
  const matches = [];
  for (const zone of zones) {
    if (!zone.services.includes(service)) continue;
    if (zone.exclude.some(b => inside(point, b))) return null;
    if (!zone.areas.some(b => inside(point, b))) continue;
    if (zone.closed) return null;
    matches.push(zone);
  }
  matches.sort((a,b) => b.priority - a.priority);
  return matches[0]?.priority === matches[1]?.priority ? null : matches[0];
}

function validLimits(value) {
  return value && positive(value.maxKm) && positive(value.maxMinutes) &&
    value.maxKm <= 1000 && value.maxMinutes <= 1440 &&
    Object.keys(value).every(key => ['maxKm','maxMinutes'].includes(key));
}

function routing(endpoint, request = fetch) {
  if (!endpoint) return null;
  let base;
  try { base = new URL(endpoint); } catch { return null; }
  if (base.protocol !== 'https:' || base.username || base.password || base.search || base.hash) return null;
  return async (a,b) => {
    const target = new URL(base);
    target.pathname = target.pathname.replace(/\/$/, '') + '/table/v1/driving/' + a.join(',') + ';' + b.join(',');
    target.searchParams.set('annotations', 'distance,duration');
    const response = await request(target, { signal: AbortSignal.timeout(5000), redirect: 'error' });
    if (!response.ok) throw Error('Route unavailable');
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > 65536) throw Error('Oversized response');
      chunks.push(chunk);
    }
    const result = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if (result.code !== 'Ok' || result.fallback_speed_cells?.length) throw Error('No reliable route');
    return result;
  };
}

const nonnegative = n => Number.isFinite(n) && n >= 0;
async function evaluate(zones, service, base, destination, limits, route, measurement, directed = false) {
  if (!destination) return 'address_required';
  if (!base || !validLimits(limits)) return 'unavailable';
  for (const entry of [base, destination]) {
    if (!entry.confirmedAt || !Array.isArray(entry.point?.coordinates) ||
        !coordinatesValid(...entry.point.coordinates)) return 'unavailable';
  }
  const a = base.point.coordinates;
  const b = destination.point.coordinates;
  const zone = area(zones, b, service);
  if (!zone) return 'outside_coverage';
  if (zone !== area(zones, a, service)) return 'unavailable';
  if ([base, destination].some(x => x.source === 'device' &&
      (!nonnegative(x.accuracyMeters) || x.accuracyMeters > zone.maxSnapMeters))) return 'check_entrance';
  if (!route) return 'routing_unavailable';
  try {
    const data = await route(a,b);
    const legs = (directed ? [[0,1]] : [[0,1],[1,0]]).map(([i,j]) => ({
      metres: data.distances[i][j], seconds: data.durations[i][j],
      snaps: [data.sources[i].distance, data.destinations[j].distance],
    }));
    if (legs.some(l => !nonnegative(l.metres) || !nonnegative(l.seconds) ||
        l.snaps.some(n => !nonnegative(n)))) return 'routing_unavailable';
    if (legs.some(l => l.snaps.some(n => n > zone.maxSnapMeters))) return 'check_entrance';
    const metres = Math.min(zone.maxKm, limits.maxKm) * 1000;
    const seconds = (Math.min(zone.maxMinutes, limits.maxMinutes) - zone.bufferMinutes) * 60;
    if (legs.some(l => l.metres > metres || l.seconds > seconds)) return 'travel_limit';
    if (measurement) {
      const [outbound, inbound = outbound] = legs.map(l => Math.ceil(l.seconds / 60) + zone.bufferMinutes);
      Object.assign(measurement, { region: zone.region, version: zone.version, outbound, inbound,
        travelMinutes: Math.max(outbound, inbound) });
    }
    return 'within_limits';
  } catch { return 'routing_unavailable'; }
}

module.exports = { policy, area, routing, services, validLimits, evaluate };
