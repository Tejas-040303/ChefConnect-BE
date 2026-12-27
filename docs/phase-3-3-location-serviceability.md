# Phase 3.3 · Location, geocoding and serviceability

**Design only. Booking expansion remains on hold.** Support addresses in any location. Offer a particular service only where operations, providers and verified supply can fulfil it. Pune is the initial pilot example. No city, country, postal format, timezone, mapping vendor, travel radius or currency is a global default.

[Service contract](phase-3-1-business-model.md) · [Operational journeys](phase-3-2-operational-journeys.md) · [Launch checks](marketplace-readiness.md)

## The decision a customer needs

“Can someone fulfil this particular request here, at this time, and still meet their other commitments?” Two homes in one postcode may be an hour apart by road. A chef across a municipal boundary may be five minutes away. Address validity, operating coverage and availability are three different questions.

| Customer sees | Meaning | Next action |
| --- | --- | --- |
| Confirm your entrance | Conflicting locality, ambiguous geocode or insufficient precision | Choose a candidate, move the pin or request assisted entry |
| Service hasn't launched here | Valid place outside active coverage for this category | Offer an optional locality-only waitlist. Do not solicit a full address |
| No feasible slot | Covered, but capacity, hours or trip limits fail | Offer checked alternative dates, providers or a separately eligible service |
| We can't verify travel right now | Missing, stale or unreliable route data | Retry or request dispatch review. No unverified confirmation or charge |
| Available until the displayed expiry | A specific offer passed current checks | Show quote and expiry. Confirm only after atomic revalidation |

Discovery can start with a locality. Mark results provisional until the customer confirms a service point and time. Never infer that a nearby chef is bookable from a city string, distance badge or recommendation score.

## Address capture without mandatory GPS

1. Let the user choose a country or territory and search in their preferred script. Support place name, address, landmark, postal code where applicable, map pin, accessible text list and assisted entry. Ask for optional one-time device location only after an explicit action. A customer may book for a different place.
2. Show plausible matches with administrative area, country, locality and recognizable landmarks. Preserve the original spelling alongside normalized fields. Do not silently accept the first result, replace a manually confirmed pin or require every address to have a street number or postcode.
3. Ask for the usable entrance or handover point. Keep apartment, floor, gate instructions and temporary access information separate. Flag conflicting pins, locality centroids, weak accuracy or inaccessible routing points for correction. A geocoder match does not verify identity or occupancy.
4. For an unmapped village, gated society, campus or high-rise, record the road access point and last-mile access time. Obtain recipient agreement for a different meeting point. Never shift an at-home visit to a road junction. If no safe route can be established, hold for review.
5. Version edits. A saved-profile change cannot silently move a confirmed visit. Recheck every affected leg, capacity and price before swapping reservations. Preserve the original plan until the parties explicitly agree or the cancellation process resolves it.

## Regional policy and records

| Record | Minimum design contract |
| --- | --- |
| Market | Stable ID, applicable jurisdictions, operating authority, locales, currency and minor-unit rules, units, supported modes, routing coverage, support roster and emergency guidance |
| Zone version | Stable ID, version, effective interval, service type, polygon or multipolygon with exclusions, approved adjacent corridors, IANA timezone, local holidays, staffed hours, closures, cutoffs, named operator and approval history |
| Location version | Opaque ID, owner, purpose, user-entered address, region-specific components, source, precision, accuracy, point, access point, user confirmation time and restricted instructions. Record storage rights and expiry separately for provider-derived fields |
| Professional and kitchen | Verified identity, private operating base, kitchen entrance, preferred areas, permitted modes, maximum road distance and time by service, return constraints, equipment and available calendar. Courier eligibility is independent |
| Travel leg | Origin and destination version IDs, earliest departure and deadline as instants, mode, access allowances, route distance in metres, estimated seconds, traffic basis, provider, confidence, observation and expiry time |
| Decision | Request and occurrence IDs, policy and calendar versions, decision time, result, internal reason, offer expiry, constrained resources and recheck triggers. Only public reason and safe alternatives leave dispatch |

Use WGS84 GeoJSON coordinates in longitude, latitude order. Validate finite ranges and geometry on the server. Test swapped axes, polygon holes, edge points, islands and wraparound at the date line. Use a geospatial index for candidate lookup. Postal codes help search and reporting. They do not grant eligibility. Reject invalid polygons at publication.

Publish versioned policies by service. Exclusions and emergency closures override inclusions, including boundaries. Include a point on an outer edge only under a published ownership rule. Resolve overlaps by explicit priority, block ambiguous ties and require an approved corridor for cross-zone trips. A corridor must also satisfy every applicable jurisdiction. Never infer cross-border permission. Missing limits do not mean unlimited travel. Provide preview, audit, rollback and an immediate stop for new sales. Route existing commitments to dispatch when a policy changes.

Use the service location's IANA timezone for local promises. Persist UTC instants plus zone and original local date/time. Display both zones when provider and recipient differ. Expand recurring visits by local calendar date, not by adding 24 hours. Ask for a choice on repeated times and a new time on nonexistent ones. Check origin, destination and staff hours in their respective zones. Test ordinary midnight, overnight work and daylight-saving changes. The current +05:30 reservation logic in [booking.js](../backend/services/booking.js) needs migration before other timezones open.

## Eligibility sequence

1. Validate the confirmed point, service, date, zone and coverage. Apply legal restrictions, closures, lead time, operating hours, support availability and eligibility of each resource.
2. Shortlist nearby verified supply using geometry and calendar constraints. Straight-line distance may prefilter impossible candidates. It cannot approve a trip. Rank only feasible offers. Provide a deterministic fallback if personalization is unavailable.
3. Build each person's actual itinerary from the prior commitment or approved starting point through all required stops to the next commitment or agreed return endpoint. Include procurement, setup, rest, cleanup, parking, entrance and handover. Do not reveal another customer's origin or destination.
4. Ask for road routes in the correct direction and supported mode at the planned departure. Distinguish live, predicted, historical and unavailable traffic. Check every leg against both the professional's and market's maximum travel time and distance. Never substitute car routing for an unsupported mode silently.
5. For each leg, earliest arrival equals departure plus travel estimate, contingency and access time. Charge each time allowance once. Arrival must be no later than the deadline. Propagate finish times forward, checking outbound feasibility, workload and food safety as well as inbound travel. Phase 3.4 defines estimation and remuneration. A surcharge cannot make an unsafe trip eligible.
6. Quote against immutable inputs with expiry no later than the earliest route, policy, price or hold expiry. At acceptance, validate fresh routes and atomically compare calendar and policy versions while reserving every required resource. If stale, release provisional holds and re-quote. Never hold a database transaction open during a maps call.
7. Re-evaluate on changed pin, groceries, menu, assignment, earlier delay, suspension, closure and before departure. A new failure on an accepted booking creates an assigned dispatch case. Notify both parties and protect help, receipts and refunds.

| Path | Required checks |
| --- | --- |
| Single home visit | Prior stop → optional shopping → household entrance → next job or safe return. One calendar per verified person across accounts |
| Recurring visit | Evaluate each local occurrence separately, including holidays and location changes. Offer an explicit revised series if one date fails. Recheck future trips as forecast coverage improves |
| Customer-supplied delivery | Confirm intake availability, collector or agreed drop-off, safe custody to kitchen, preparation cutoff and outbound courier leg. No substitution without consent |
| Kitchen-supplied delivery | Confirm procurement, portion and batch capacity, courier pickup and recipient handover before both delivery and food-safety deadlines. Self-delivery also blocks the chef calendar |

## Privacy and failure handling

- Discovery shows a coarse area and approximate travel band. Candidates receive feasibility and work requirements. Exact directions are time-limited to the assigned visitor or courier for that leg. A delivery kitchen sees no household pin unless independently assigned transport. Finance receives charge evidence without precise coordinates.
- Use server-side access checks, restricted credentials, encryption, purpose-specific retention and audited case access. Mask household and provider bases, suppress precise distances that expose another person's address, and revoke access on reassignment, cancellation or completion. Keep street addresses, coordinates and access notes out of analytics, notifications, model exports and routine logs.
- Send only necessary location and mode data to approved providers. Never send names, contact numbers, health notes or entry codes. Restrict persistence, attribution, map display and cross-provider use to licensed terms. Retention and deletion rules require regional approval. No background tracking by default.
- Bound retries, timeouts and spend. Cache only permitted data with a scoped key and expiry. Never reuse a route across modes, directions or departure windows. Apply a licensed secondary provider only after local validation. With unreliable results, keep browsing provisional, stop new confirmations and send active trips to staffed dispatch. No automatic cancellation solely from an outage.

## Mapping provider decision

Proposed pilot approach: keep search, display, geocoding, directions and matrix requests behind separate adapters. Trial one managed stack per market. Test Google Maps Platform and Mapbox on the same consented local scenarios before choosing. Use an OSM-based stack as an alternative where operations can maintain it. Do not buy a global contract or assume the cheapest listed route is the cheapest completed booking.

| Option | Evaluate locally | Costs and constraints to verify |
| --- | --- | --- |
| [Google Maps Platform](https://developers.google.com/maps/billing-and-pricing/pricing) | Places, Geocoding and Routes coverage, scheduled traffic and mode support | Check billing region, SKU, field selection, autocomplete session rules, matrix elements, display and storage terms |
| [Mapbox](https://www.mapbox.com/pricing) | Search, geocoding, map presentation, directions and matrix coverage | Check search sessions, map loads, matrix billing, vehicle profiles, traffic horizon and permanent versus temporary results |
| [OpenStreetMap](https://www.openstreetmap.org/copyright) with hosted or self-managed search and routing | Local address coverage, update frequency, Nominatim or Pelias search, OSRM or Valhalla routing, separate traffic source | Budget tiles, compute, updates, data licences, traffic, redundancy and on-call support. Follow [public Nominatim policy](https://operations.osmfoundation.org/policies/nominatim/) and [tile policy](https://operations.osmfoundation.org/policies/tiles/). Do not rely on public endpoints for production autocomplete |

**Illustrative monthly workload, not a price quote.** Assume 1,000 quote attempts, 600 map loads, 800 search sessions, 1,000 final geocodes, 5 shortlisted providers per attempt and two directed matrix elements per provider. This yields 10,000 matrix elements. For 300 accepted bookings with two final legs checked at acceptance and departure, budget 1,200 additional route calculations. Add procurement, retries, cancellations, recurring dates and multi-stop deliveries separately. Billable requests and elements can differ.

For each vendor, convert the same workload into its actual billing units. Apply each SKU's eligible included usage and tiered rates, then fixed fees, support, hosting, traffic, tax and exchange costs. Divide total cost by fulfilled bookings, including costs of unsuccessful searches in the numerator. At 250 fulfilments, a hypothetical ₹5,000 monthly spend is ₹20 per fulfilment. Recalculate for 10× demand and fewer conversions. Record tariff URL, date, billing country and currency before selecting. Live rates and local data quality remain unverified.

Compare entrance accuracy, ambiguous results, route availability, ETA underestimation at peak hours, latency, error rate and cost per fulfilled booking. Include urban, rural, multilingual and inaccessible routes. Reject providers that fail privacy or safety review regardless of price. Limit searches to selected areas, debounce input, shortlist before paid routing and monitor per-market usage. Never disable safety checks to meet budget.

## Acceptance scenarios for implementation

| Case | Expected outcome |
| --- | --- |
| Pune example: prior job ends 11:45, road ETA 40 minutes, total access and buffer 15 minutes | Reject 12:30. Earliest arrival is 12:40. Check onward trip before offering 12:45 |
| Same postcode, bridge closed. Another provider across an approved zone edge has a safe short trip | Reject the blocked route. Evaluate the cross-zone provider on actual road time |
| Valid rural address without postcode, GPS declined and two villages share a name | Allow text and assisted correction. Require an agreed access point before quoting |
| Two overlapping active zones, an excluded enclave and an exact boundary point | Exclusion wins. Apply published ownership or block ambiguity. No duplicate quotes |
| Customer abroad books at a relative's home | Use confirmed service point and local time. Ignore device location for eligibility |
| Weekly series crosses a clock change | Keep the intended civil time. Explicitly resolve missing or repeated times before acceptance |
| Shopping fits inbound but causes a missed next job | Decline that itinerary or offer a separately approved option without shopping |
| Last portion available but courier trip exceeds food deadline | No offer or charge. Release provisional capacity |
| Pin moves during acceptance, two users reserve one chef or a route expires | Stale version cannot commit. One feasible reservation wins. No double debit |
| Mapping quota exhausted during a live job | Stop unverified offers. Preserve active support and escalate affected trips |
| Assignment changes or permission is revoked | Prior actor loses directions on every channel. No precise point in notifications or logs |
| New region lacks approved policies or a supported transport mode | Address entry works. Confirmation remains unavailable until local review |

**Handoff.** [Phase 3.4](phase-3-4-travel-time-and-cost.md) receives an ordered list of legs, mode, cost units, time windows, route basis, uncertainty, access allowances and versioned limits. It must return time and travel compensation separately, including who funds each leg, how shared trips avoid double reimbursement, and when consent is required again. No launch until the [operational gates](marketplace-readiness.md) are evidenced.
