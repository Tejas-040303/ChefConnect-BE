# Service and completion

## Enable the pilot

Follow the [dispatch setup](phase-5-6-dispatch.md). New bookings created with VISIT_DISPATCH=enforce store serviceVersion 1 inside each dispatch record. This covers solo orders, individual recurring dates and each team member. No new credentials or flags are required. Older records retain their previous completion workflow. Turning enrollment off affects new bookings only. Keep the current API, identity and routing prerequisites available until all active visits are resolved.

## Walk through a visit

1. Complete household readiness, departure and in-person arrival verification. Arrival alone does not unlock payment.
2. In Current orders, the assigned chef confirms kitchen safety, ingredients, dietary requirements and the agreed menu. Start service is valid from the scheduled start until the end of the booked duration. The API checks professional eligibility again.
3. After serving, the chef confirms handover of the agreed dishes and portions, storage and reheating guidance, and cleanup. The server records elapsed seconds between service start and handover. These are participant attestations. The system cannot independently verify physical work.
4. In Bookings, the household checks the handover and selects Accept handover or reports a concern. Acknowledgement completes a solo order or weekly occurrence and allows its existing payment flow. No payment is collected by this action. Each team member requires a separate handover. The final acknowledgement completes the team reservation. Team settlement remains outside this pilot.
5. A chef can stop work or the household can dispute a visit before acknowledgement. Choose a reason. If unsafe, leave immediately and use local emergency services. The visit goes to review and completion is blocked. Admins can inspect the reference, reason, duration and event history in Order management.

## Exceptions and limits

- Verified arrivals, ongoing work and pending handovers past the scheduled end appear in admin alerts. Handover and acknowledgement remain possible after the scheduled end. There is no automatic acceptance, extra charge, overtime approval or calendar extension.
- Support must handle unresolved issues and possible downstream delays manually. This phase records disputes. It does not adjudicate them, issue refunds, grant replacements or resolve post-acceptance complaints.
- The two legacy chef completion endpoints and admin status changes cannot complete a versioned visit. The customer decision and booking update share a transaction. Stale revisions cannot overwrite another decision.
- The elapsed time is wall-clock time between recorded events, including breaks. Calendar capacity continues to use the booked interval and travel buffers.

## Verification

Run `node e2e/check.mjs` at the repository root. The disposable browser test uses a simulated clock to record 90 minutes of work, reloads the household view, checks elapsed time and accepts the handover before simulated payment. API checks cover premature starts, missing attestations, role and ownership boundaries, duplicate decisions, review blocks and partial team acknowledgement.
