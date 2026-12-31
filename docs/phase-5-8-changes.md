# Changes and cancellations

## Pilot scope

This flow uses confirmed visits created under [dispatch](phase-5-6-dispatch.md) with [service tracking](phase-5-7-service.md). No additional environment switch is needed. Keep travel, identity, capacity and dispatch enforcement active through the last commitment. Use staging accounts. Regional terms, reimbursement rules and payment settlement still require review before launch.

- The customer or assigned chef can cancel before the scheduled start while the household is scheduled or ready. A weekly cancellation affects one occurrence. A team cancellation affects all members and requires every member to be eligible. After departure or start, use the problem report and support process.
- In Bookings or Current orders, open the visit options to see the local date, time, scope and simulated cost. The pilot collects no advance payment and assesses no penalty. The released total is the removed booking amount, not a refund. Team reservations have no charge. The API stores the actor role, reason, server time and simulation. It does not issue credits, calculate grocery costs or transfer money.
- Pending visits retain their existing cancellation rules. Team roster changes and partial team withdrawals are outside this increment.

## Request a change

1. From a confirmed individual visit, choose a proposed date and chef. Weekly changes affect only the selected visit. The start time, shift end, guest count, duration, entrance, menu and unit prices stay fixed. The original chef can be selected for a new date. Candidate discovery checks up to 100 verified available profiles. A listed name is not a guarantee of availability.
2. Changing chefs is unavailable for recorded allergies, dietary constraints or special instructions. Matching menu names and prices do not independently establish equipment or training equivalence. Use manual review if those checks are needed.
3. Review the amount and confirm. Both calendars stay protected during the hold of up to five minutes, ending no later than the original start or proposed departure. The chef sees a limited offer in Current orders. The proposed chef receives no customer address in the offer.
4. A withdrawal, decline, dispatch update or timeout releases the hold. A failed recheck leaves the original confirmed. The requester can withdraw the offer or let it expire. If the original chef is unavailable, cancel promptly rather than relying on an unaccepted replacement.
5. Acceptance rechecks the proposal and swaps bookings in a transaction. The previous chef loses access to directions in cancelled-order history. The replacement starts a fresh readiness flow. No payment is taken.

## Missing chef or unavailable customer

Check the entrance and try to contact the other party. A customer can report a missing chef after 15 minutes from scheduled start. A chef can report no access 15 minutes after the later of scheduled start and reported arrival. Contact is self-attested. The grace period is a pilot assumption. Use Report a problem immediately for safety issues. Never wait in an unsafe location. A no-show report records a concern in Order management for manual review. It does not determine fault, release the calendar or trigger a financial decision.

See [Operational recovery](phase-5-9-recovery.md) for automatic case creation and the support decision process.

## Verification

Run `node e2e/check.mjs` against the temporary database. Coverage includes declined offers, failed routing, competing cancellations, unauthorized actions, protected addresses, replacement consent, team cancellation, grace-period boundaries and an individual weekly cancellation in Chromium.
