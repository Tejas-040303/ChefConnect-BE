# Phase 4.4 — Service areas and travel preview

Use this development preview to screen a trip between two saved private entrances. It is independent of the address in the legacy booking form. A positive result does not reserve time, calculate prices, authorize a visit or change legacy checkout. Existing bookings are unaffected.

## Try the automated version

From the repository root run `node e2e/check.mjs`. The test process sets its own zone, two synthetic points and simulated routes. No changes to the local environment or external map account are necessary.

## Optional manual setup

Update existing backend/.env entries once and restart the API. The synthetic example covers a small area around 139.7° E, 35.6° N. Use only fictional test points. Replace the region and bounds for any other geography. These are sample limits, not operational recommendations.

~~~dotenv
PRIVATE_LOCATIONS=true
MARKETPLACE_PREVIEW=true
MARKETPLACE_REGIONS='[{"region":"demo","services":["home_visit","recurring_home","meal_delivery"]}]'
TRAVEL_PREVIEW=true
TRAVEL_ZONES='[{"region":"demo","version":1,"priority":1,"closed":false,"areas":[[139,35,140,36]],"exclude":[],"maxKm":15,"maxMinutes":45,"bufferMinutes":5,"maxSnapMeters":100}]'
OSRM_URL=
~~~

Use only an approved HTTPS OSRM-compatible driving server with the Table service and distance and duration annotations. Supply the base URL without credentials, query string or fragment. No default public router receives pins. Blank or invalid routing configuration leaves zone checks available and returns routing_unavailable for otherwise eligible trips. The separate Photon search configuration cannot supply road estimates.

1. In Chef Settings, enter a private base, opt in to travel checks and supply positive whole-number kilometres and minutes per direction. Confirm and save. Existing bases require explicit opt-in. Unchecking and saving withdraws consent. Saving a location while travel preview is disabled clears its travel preferences.
2. In Customer Settings, save the destination entrance. Select an active, available, verified chef with valid identity where enforced. Open Book This Chef, select the type of service and choose Check travel.
3. Try an excluded point, a disabled zone and a stricter chef limit. A route check can be repeated after editing either entrance. Switch TRAVEL_PREVIEW to false and restart to hide the preview and disable the endpoint.

## Decision rules

- Each zone references a catalog region and its service list. A region has one versioned policy. Both points must resolve to the same region. Bounds are inclusive [west, south, east, north] in degrees. Multiple boxes form a union. West greater than east crosses the date line. Exclusions and closed coverage take precedence for the service. Highest priority wins and ties block the check.
- Check reported device accuracy and provider snapping against maxSnapMeters. Route both directions with one driving matrix. Each leg must meet both the chef and zone limits. Add bufferMinutes once to each leg. For a 30-minute cap with a 5-minute buffer, a 25-minute return fits and a 26-minute return fails even if outbound takes 10 minutes.
- Missing data, provider errors, timeouts and fallback estimates cannot yield a positive result. A positive answer is provisional and rechecks location revisions. The endpoint returns only a decision code and bookingEnabled=false.
- POST /api/v2/serviceability uses customer authentication and accepts only chefId and service. The API loads both private points server-side. A client cannot choose another customer or supply coordinates or a provider URL. Preview checks are limited to 12 per customer per minute per API instance.

## Before rollout

The configured operator receives both coordinates in a URL path. Review consent, provider retention and proxy log redaction before using real locations. Require shared abuse prevention and test repeated location edits for inference risks. Avoid recording precise positions in analytics.

This version checks rectangular endpoint coverage and ordinary driving estimates. It does not inspect the entire route for boundary crossings, model complex polygon corridors, traffic at a scheduled departure, intermediate shopping stops, separate courier assignments, prior and next commitments or every recurring date. Delivery and recurring options screen a single base-to-address trip only. Keep sales gated until approved regional geometry, scheduling, safety and transactional revalidation are implemented. See [location rules](phase-3-3-location-serviceability.md) and [travel rules](phase-3-4-travel-time-and-cost.md).
