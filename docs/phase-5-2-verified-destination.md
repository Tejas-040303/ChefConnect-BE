# Phase 5.2 — Verified destination and travel feasibility

For single-chef home visits, the customer reviews their saved address and entrance before requesting availability or booking. Change it in customer Settings and reopen checkout to confirm the new destination. A saved pin records the account holder’s confirmation. It does not prove occupancy or postal accuracy.

## Rollout

1. Keep BOOKING_TRAVEL=off for existing checkout. Run `node e2e/check.mjs` from the repository root to exercise enforcement using temporary MongoDB and simulated roads. No live provider is required for this test.
2. Configure [private entrances, zones and an approved HTTPS OSRM endpoint](phase-4-4-travel.md). Enable PROFESSIONAL_IDENTITY=enforce and CAPACITY_MODE=enforce. Use home_visit zones for the intended regions and increase the zone version when changing rules. Limit access to routing logs because requests include exact points.
3. Resolve or let existing pending holds expire before switching modes. Deploy the matching frontend and backend together. Set BOOKING_TRAVEL=enforce in backend/.env and restart every API instance. Invalid configuration blocks startup. Check one valid visit and one out-of-zone visit using test accounts.
4. To roll back, drain pending holds first and restore off across instances. A bound pending hold cannot bypass checks while disabled. An older unbound hold cannot be accepted under enforcement. Cancel and rebook if necessary.

## Decisions

- Discovery considers the measured trip when checking calendar fit. Availability gives an estimate only. Booking and chef or admin acceptance each request fresh road estimates from the operating base to the destination and back. These are driving estimates without live traffic.
- Both legs must satisfy the zone, road snapping and chef limits. Reserve the longer leg including the zone buffer, with at least 30 minutes on each side. A 15-minute outbound and 35-minute return reserve 35 minutes before and after service.
- Booking stores the address and a private snapshot of revisions, zone version and times. No coordinates are copied into that snapshot. The order transaction checks both source revisions again and rejects stale route results after 30 seconds.
- A changed entrance, changed zone version or trip exceeding the reserved buffer blocks acceptance (409). Cancel and rebook with fresh confirmation. If the router is unavailable (503), retry before the hold expires. Replaying an already successful request key with the same payload returns the original order.
- Existing confirmed orders are not rerouted by subsequent Settings edits. Direct travel between consecutive customers and scheduling outside the existing IST calendar belong to Phase 5.3. No travel charges are added here.
