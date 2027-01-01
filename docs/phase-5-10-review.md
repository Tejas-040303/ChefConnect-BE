# Phase 5.10 — Booking and field operations review

The review covers the changes since Phase 4 at `64d64fb`. The merge target is the development branch `main`. Keep the existing rollout switches off by default. A merge does not authorize live visits or payment settlement.

## Findings addressed during review

- The backend lockfile used ws 8.23.2. Update the manifest and lockfile to 8.23.4 for [GHSA-8862-65x6-997w](https://github.com/advisories/GHSA-8862-65x6-997w) and [GHSA-25qv-j4h4-x525](https://github.com/advisories/GHSA-25qv-j4h4-x525). Run `npm ci` in backend when updating an existing checkout.
- Pending and historical chef responses and some socket events contained household directions. Chef lists, details, decisions and receipts now use the same visibility rules. The assigned chef can read directions during confirmed work. Review, cancellation, replacement and completion remove access on subsequent reads. Each team member loses access separately on stop or handover acceptance. Customer and support access follow their existing authorization. Previously viewed data cannot be recalled.
- New booking events carry inbox fields only. Status events carry a reference and status, and the client refreshes the booking. The customer retains the original booking and receipt. Private support statements remain in the case.
- A switch back to legacy capacity could allow another customer to take a protected slot. With capacity off or in preview, checkout now refuses legacy writes for a chef with a protected solo, weekly, team or change reservation on the same or adjacent service date. This conservative rollback guard can block a non-overlapping shift. Restore enforcement to calculate actual feasibility. Expired pending holds do not block the calendar.
- A pending visit with an enforced travel buffer cannot be accepted without enforcement. A tracked weekly visit cannot be moved into an untracked booking when dispatch enrollment is off. The original stays intact.

## Follow-up checks before merge

- Keep the chef inbox open while the customer requests a weekly series. Changes trigger an authenticated refresh. Socket messages omit household directions and dietary information. Confirm that all dates arrive without a reload and that the chef can act on each date separately.
- Review the booking's declared allergies and diet. A chef must explicitly acknowledge recorded requirements before accepting each visit or proposed change. Decline when safe preparation is uncertain. Admins cannot accept on the chef’s behalf in those cases. The API records the decision time. This is a chef attestation and does not certify ingredients or physical kitchen safety. The team pilot still reserves time only.
- Set `BOOKING_TIME_ZONE` consistently on every API instance. Kitchen hours and discovery use that configured service zone. The checkout stores it on new bookings. Calendar dates represent local day labels, so a device west of UTC must see the same day. Old bookings without snapshots retain their original India time basis.
- An assigned chef cannot depart or start service while another tracked solo or team assignment is travelling, arrived, verified or working. Report a stop if work cannot safely continue. Handover releases this active-work guard while the household reviews the service. Reserved calendar intervals continue to apply.

### Handling overruns

In **Order management → Visit alerts**, check **Next visit at risk**. The estimate keeps the booked duration from the actual or expected start and accounts for both reserved travel buffers. Support sees the earliest affected confirmed appointment, its start and its departure time on the device clock. Check the chef's ETA, contact the affected household privately and agree on a new time, replacement or cancellation. Recheck the queue after each change. Never share another household's location or dietary details. The estimate does not reroute the chef, move a booking, adjust payment or send a customer promise. Staff must monitor the queue while visits are active.

## Merge checks

1. Compare the feature tip with the current main commit. Check merge conflicts and changes to configuration, lockfiles and tracked files. Keep credentials, reset scripts, logs and reports out of Git.
2. In a clean checkout use Node 22.20 or a compatible supported runtime. Run `npm ci` in backend, frontend and e2e. Run `npm audit` in each and `npm audit --omit=dev` in backend and frontend. Investigate new findings before approval.
3. Run `node e2e/check.mjs` from the root. Confirm the revision in `e2e/reports/latest.txt`, zero failures and zero skipped tests. Keep the report with the review. Check the production build and the Chromium journey as well as the API and model tests.
4. Verify the branch in GitHub immediately before merging. Check the review decision and any required checks. Repeat verification if the reviewed code changes.

| Area | Checks to review |
| --- | --- |
| Booking and travel | Duplicate keys, changed quotes, route outage, stale entrances, adjacent trips and ambiguous local times |
| Capacity | Competing customers, overlapping teams, weekly rollback, pending moves, hold expiry and feature rollback |
| Authorization and privacy | Customer and chef boundaries, unrelated accounts, team member isolation, address lifecycle, socket payloads and staff-only notes |
| Field work | Readiness, assigned arrival, service handover, no-show grace periods, duplicate decisions and completion guards |
| Recovery and money | Failed case writes, escalation, independent review, change consent, competing cancellation, payment retries and unchanged receipts |

## Staging and rollback

- Use a disposable replica set for tests. Staging needs a separate database, verified indexes, identical flags and a consistent service time zone on all API instances. Do not transfer demo records, credentials or simulated identity approvals to production.
- Enable [identity](phase-4-2-professional-identity.md), [location and travel](phase-5-2-verified-destination.md) and [capacity](phase-5-3-calendar.md) first. Verify both road legs with an approved provider in each intended region. Enable [dispatch](phase-5-6-dispatch.md) before taking visits that require field tracking. Without dispatch, the team pilot only reserves time. Keep teams and weekly bookings disabled until separately approved.
- Stop new enrollment first. Drain pending requests and change holds. Keep the current routes, calendar locks, identity checks and support tooling running for existing visits. Preserve booking keys, dispatch records, case history and receipts. An older API that ignores these records is unsafe while commitments remain.
- Before accepting real customers, verify a second authorized reviewer, a staffed escalation route, monitored deadlines, retention and emergency procedures. Rehearse [case recovery](phase-5-9-recovery.md) and test live routing and notifications in staging. Travel pay, fees, refunds and settlement remain in Phase 6. The automated suite uses temporary data and simulations.
