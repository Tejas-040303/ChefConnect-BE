# Phase 4.6 — Provisional home visit search

The customer directory has an optional search under **Filters → One-time home visit**. Enter the exact shift start in IST, date, hours and guests. Check visits uses the signed-in customer's saved entrance. Searching sends entrance coordinates to the configured routing provider for the relevant candidates. Enable only with appropriate consent and an approved provider.

## Configuration

Keep DISCOVERY_PREVIEW=false by default. To test, configure [private locations](phase-4-3-private-locations.md), [travel zones, service catalog and routing](phase-4-4-travel.md) for home_visit and [capacity enforcement](phase-4-5-capacity.md) with enforced identity. Set DISCOVERY_PREVIEW=true in backend/.env and restart. Set it back to false and restart to hide search and disable the POST endpoint. No data migration is required.

## Contract and boundaries

GET /customer/discovery returns the feature state. POST /customer/discovery accepts date (YYYY-MM-DD), start (HH:mm), guests (positive integer), hours (1 through 6) and an optional after cursor. Both routes require a customer. A page scans up to five active, verified, available chef profiles with the requested shift start, ordered by ID. A next cursor means further candidates remain even if this group has no matches. The client intersects returned IDs with the directory filters and suppresses recommendation badges and ordering during a search. Ten searches per minute are allowed per customer.

Each result requires a valid professional through the shift, a priced menu item, capacity for a one-dish estimate, and both driving legs within zone, chef and schedule limits. The check uses the current 30-minute travel allowance per leg including the zone buffer. A changed entrance invalidates the result. Routing errors do not silently return unverified matches.

Search is read-only. It does not bind the booking address, reserve a slot, price the visit or evaluate a selected menu. The existing booking flow separately checks the actual menu and calendar. Edited search inputs restore ordinary browsing. This pilot uses the existing IST schedule across configured locations. Regional clocks, connecting routes between actual jobs, team assignments, recurring visits, final address verification and ranking remain outside this preview.

Run node e2e/check.mjs. The regression suite uses synthetic locations and a simulated road provider.
