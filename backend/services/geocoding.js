const coordinatesValid = (longitude, latitude) =>
  Number.isFinite(longitude) && Math.abs(longitude) <= 180 &&
  Number.isFinite(latitude) && Math.abs(latitude) <= 90;

function candidates(data) {
  if (!Array.isArray(data?.features)) throw Error('Invalid location response');
  const results = [];
  for (const feature of data.features) {
    const point = feature?.geometry;
    if (point?.type !== 'Point' || !Array.isArray(point.coordinates)) continue;
    const [longitude, latitude] = point.coordinates;
    if (!coordinatesValid(longitude, latitude)) continue;
    const p = feature.properties || {};
    const parts = [p.name, p.housenumber, p.street, p.district, p.city, p.state, p.postcode, p.country]
      .filter(value => typeof value === 'string' && value.trim()).map(value => value.trim());
    if (!parts.length) continue;
    results.push({ label: [...new Set(parts)].join(', ').slice(0, 250), longitude, latitude });
    if (results.length === 5) break;
  }
  return results;
}

// Optional operator-approved Photon endpoint. Never send saved fields or session data.
function geocoder(endpoint, request = fetch) {
  if (!endpoint) return null;
  let url;
  try { url = new URL(endpoint); } catch { return null; }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return null;
  return async query => {
    const target = new URL(url);
    target.searchParams.set('q', query);
    target.searchParams.set('limit', '5');
    const response = await request(target, {
      signal: AbortSignal.timeout(4500), redirect: 'error', headers: { Accept: 'application/json' },
    });
    if (!response.ok) throw Error('Location search unavailable');
    const chunks = [];
    let bytes = 0;
    for await (const chunk of response.body) {
      bytes += chunk.length;
      if (bytes > 262144) throw Error('Location response too large');
      chunks.push(chunk);
    }
    return candidates(JSON.parse(Buffer.concat(chunks).toString('utf8')));
  };
}
module.exports = { coordinatesValid, geocoder };
