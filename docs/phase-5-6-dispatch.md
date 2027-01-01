# Dispatch and arrival pilot

## Enable in staging

Configure [travel enforcement](phase-5-2-verified-destination.md), then set VISIT_DISPATCH=enforce and restart all API instances together. Default off preserves the old flow. Create a new reservation after enabling. Each new solo order, weekly occurrence and team member gets an independent dispatch record. Older bookings retain their original completion rules.

To stop enrolling new visits, set VISIT_DISPATCH=off. Leave travel, identity, service zones and capacity active until tracked visits finish. The backend keeps enforcing verification on enrolled orders, including after rollback of the flag. Do not roll back to a binary without these guards while visits remain open.

## Walk through one confirmed visit

1. Customer opens Bookings or Teams and confirms household readiness after checking access, groceries and adult presence. Readiness opens 24 hours before the departure window.
2. Chef opens Current orders. Departure opens at the scheduled start minus reserved travel time minus 30 minutes. The API checks the recorded entrances, road estimate, adjacent commitments, professional eligibility and current booking revision. If the check fails, do not proceed. Contact support if the issue persists.
3. Start journey sends an estimated arrival based on the buffered outbound estimate. The chef can report a delay of 1–120 minutes. A delay is an advisory estimate relative to the later of now and the scheduled start. It does not extend capacity or shift another appointment.
4. Report arrival asks the household to confirm the assigned person in person. If identity or safety is in doubt, refuse entry and report a problem. Verified arrival alone does not mark work complete or transfer money.
5. Normal actions close at the scheduled start plus booked service duration. A customer or assigned chef can still report a problem before verification. This stops the affected arrival flow and flags it for manual review. For a team, check each chef separately.

## Support

In Order management, inspect Dispatch alerts for reported issues, delays, overdue arrivals or missing verification at the end of the window. The page polls every 30 seconds and shows up to 100 single/weekly and 100 team entries with event timestamps. Compare the booking reference and parties, contact them through approved support channels and record the outcome separately. A report does not establish fault, release a slot or trigger an automatic refund. Resolution, replacement and financial actions need later operational workflows.

Customer and chef visit panels receive signed-in socket updates and refresh while mounted. Times use the viewer's device zone. No continuous GPS, SMS, push notifications, live traffic or proof of physical presence are provided. Use the existing emergency process for danger.

## Verify

Run `node e2e/check.mjs` from the repository root. The disposable browser API simulates the departure window and routing provider. API tests cover real authorization, premature requests, unavailable routes, stale updates, delay validation, independent team members and all three completion endpoints. Keep the test clock in the isolated harness only.
