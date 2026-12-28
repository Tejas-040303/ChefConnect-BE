const zone = { region: 'fixture', version: 1, priority: 1, closed: false,
  areas: [[139,35,140,36]], exclude: [[139.2,35.2,139.3,35.3]],
  maxKm: 15, maxMinutes: 45, bufferMinutes: 5, maxSnapMeters: 100 };
const config = {
  MARKETPLACE_PREVIEW: 'true', PRIVATE_LOCATIONS: 'true', TRAVEL_PREVIEW: 'true',
  MARKETPLACE_REGIONS: JSON.stringify([{ region: 'fixture', services: ['home_visit'] }]),
  TRAVEL_ZONES: JSON.stringify([zone]), OSRM_URL: 'https://router.example.test',
};
function matrix() {
  return { code: 'Ok', distances: [[0,4000],[5000,0]], durations: [[0,600],[900,0]],
    sources: [{ distance: 2 },{ distance: 3 }], destinations: [{ distance: 4 },{ distance: 5 }] };
}
module.exports = { config, matrix, zone };
