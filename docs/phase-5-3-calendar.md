# Single-chef calendar holds

## Rollout

Keep BOOKING_TRAVEL=off to retain legacy checkout. For travel enforcement follow [the routing setup](phase-5-2-verified-destination.md). Use one IANA BOOKING_TIME_ZONE per deployment, default Asia/Kolkata. Keep the default for existing Indian schedules. Before changing it, drain pending and future visits, review recurring weekly hours with chefs and restart every instance with identical settings. Other screens may still assume IST. This release does not assign different zones to individual chefs.

Dates remain local YYYY-MM-DD labels. Checkout displays the configured zone. The server converts slot boundaries to instants, rejects ambiguous or nonexistent local boundaries and checks actual elapsed time against the requested duration. Capacity records retain the zone. Older commitments without a zone use Asia/Kolkata.

## Customer flow

1. Confirm the entrance, select dishes and a shift, then check availability. A preview does not reserve capacity.
2. Checkout sends the returned calendarVersion with the booking. A changed schedule, nearby commitment, entrance revision or zone version requires a new check. Older API callers omitting the version still undergo current feasibility checks but cannot detect changes since their preview.
3. Submission reserves a pending visit for up to five minutes or until departure, whichever is sooner. Expired, cancelled and rejected holds stop consuming capacity even before background expiry updates the status. Acceptance must still succeed before expiry.
4. Retry an uncertain submission with the same key and payload. After a conflict, check availability again.

## Travel and workload

The base round trip remains reserved for each visit. With at least a 30-minute break after allowing for return and departure, the chef can go via base. For tighter transitions, check the directed drive from the preceding customer and to the following customer. Both the existing duty limits and the directed road checks must pass. A direct shortcut cannot override overlapping holds. Missing or changed adjacent entrances block tight transitions. No adjacent addresses are returned to the customer.

Discovery is provisional. Checkout and acceptance compare active calendar snapshots inside the transaction after routing. Concurrent reservations still serialize on the chef and professional records. The version is a freshness check, never authorization.

Run `node e2e/check.mjs` from the repository root. The fixtures simulate road responses and use disposable accounts. Live traffic and real driving times need field validation.
