# Phase 5.4 — Team reservation pilot

Use disposable profiles in staging. Team booking is outside the initial public pilot. This feature reserves time only. It does not quote, charge, dispatch or settle a team order.

For teams that chefs create themselves, see [Phase 5.11](phase-5-11-chef-collaborations.md). This page describes the original fixed roster.

## Configure

1. Complete [travel enforcement](phase-5-2-verified-destination.md) and [calendar setup](phase-5-3-calendar.md) on a MongoDB replica set. Use the same configuration across API instances. Verify the unique customer/key and member/date indexes on teamvisits before accepting requests.
2. Select two to five distinct, verified, available chef accounts with approved professional identities, private bases, travel limits and a shared weekly shift. The shift must have identical start and end on every calendar and allow two hours. Use fictional test addresses with the test router.
3. Set TEAM_CHEFS in backend/.env to the comma-separated chef account ObjectIds. Restart the backend. A blank value disables requests. One configured roster is supported per deployment. The client cannot substitute chefs.
4. As a customer, open Teams, pick a date and shared shift, choose one to eight guests and confirm the saved entrance. The pilot assumes a two-hour visit with one standard dish workload per chef. Shared shifts are provisional until submission.
5. Each member opens Current orders and accepts or declines. Refreshes run every 30 seconds. A pending visit shows names and decisions. The saved address becomes visible to assigned chefs after unanimous acceptance. Customers can cancel pending holds in Teams.

## Calendar guarantees

One document represents the whole team. Every reservation and acceptance rechecks each member's identity, schedule, travel, adjacent visits and capacity. Transactions lock in sorted account order. Solo availability, discovery and team reservations count all members on their respective calendars. Replaying the same customer request key and payload returns the existing visit.

Pending holds close after five minutes or by the earliest departure. Expiration is derived from the deadline on reads and calendar queries. Decline, pending cancellation and expiry release everyone together. A failed acceptance leaves the original pending hold in place until retry, decline, cancellation or expiry. Confirmed visits remain calendar commitments. Post-confirmation exceptions require operational review.

Drain pending holds before changing rosters. Clear TEAM_CHEFS and restart to stop new requests. Keep travel, capacity and identity enforcement active through the last confirmed visit. Existing reservations remain visible. Do not deploy an older API that ignores team calendars while commitments remain.

Run `node e2e/check.mjs` from the root. The transactional booking fixture configures a temporary roster and simulates routing. It exercises failed allocation, retries, customer isolation, decline, expiry, unanimous acceptance, competing single and team writes and disabling requests.
