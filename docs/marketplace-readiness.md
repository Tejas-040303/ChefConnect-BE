# ChefConnect operational readiness

**Decision — hold real bookings.** The [Phase 3.1 service decision](phase-3-1-business-model.md) includes single home visits, recurring household cooking and scheduled prepared-meal delivery in Pune. Customers choose who supplies ingredients. Fees are shared between customer and chef. Teams, catering, classes and paid memberships remain deferred. Each service needs its own clearance. No service is enabled by this document.

## Evidence and immediate actions

Reviewed the redesign branch at `f56afd0` and its local regression journey. Paths below are relative to the repository. The code review and tests cover the application in development. No production database, log history, third-party account, physical home visit, real settlement or legal compliance was verified.

| Finding | Evidence | Remaining decision or work |
| --- | --- | --- |
| Discovery previously returned private profile and payment fields. The separate QR handler used a chef ID and logged payment data. | `backend/controllers/Customer/chefDetailsOverCustomerController.js`, `backend/services/payments.js`, `e2e/booking.test.cjs` | This change restricts discovery and moves instructions to the owning customer's completed, unpaid order for pending or failed payment. Deploy API and UI together. Retire old clients and caches. Review any prior logs and public asset access. Exposure potential does not establish misuse. |
| The pending request includes a customer email and the order document, including address and allergy notes. | `backend/controllers/Chef/customerOrderController.js`, `backend/models/Chef/OrderSchema.js` | P0. Give the candidate only a coarse zone, travel estimate and necessary safety requirements. Release exact address only to the assigned chef in a defined window. Check HTTP, socket, email, history and support exports. |
| Discovery and booking have different eligibility rules. The price is recalculated but excludes route costs. | `backend/controllers/Customer/chefDetailsController.js`, `backend/services/booking.js`, `backend/models/Chef/ChefSchema.js` | P0. Discovery checks active and verified. Reservation also checks availability. Neither provides a travel guarantee. Enforce distance, time and the advertised minimum at quote and reservation. Normalize string minimums into integer paise. |
| Booking uses a transaction and checks the same chef, date and start time against maxOrders. | `backend/services/booking.js`, `e2e/booking.test.cjs` | P0. Existing race protection is valuable. It does not cover neighboring trips, shifted start times, duplicate identities or shared team members. |
| Both chef controllers can move Confirmed to Completed without a service-start event. | `backend/controllers/Chef/customerOrderController.js`, `backend/controllers/Chef/chefSideOrderController.js` | P0. Centralize transitions including admin paths. Keep the metric named completed. Separate proof of service, customer dispute and money. |
| Manual payment claims have attempt IDs and receipts. Reviews require paid completion. | `backend/services/payments.js`, `backend/controllers/Customer/reviewController.js`, `backend/controllers/Admin/stats.js` | P0. A chef acknowledgement cannot establish bank settlement. P1. Pair satisfaction with review coverage, complaints, refunds and cancellations. |
| Current audit scope is limited. | `SECURITY-REVIEW.md`, `backend/controllers`, `rmodel/` | Some handlers still return raw error details. Replace them with safe codes, redact logs and check retention. Owner confirms the six chef, customer and order CSVs are generated. Keep fixtures isolated, never message their contacts and exclude live exports and notebook outputs with identifiers. |
| Teams are a preview and rankings are served by the application. | `frontend/src/Components/Customer/ChefCollaborations.jsx`, `backend/controllers/Customer/recommendationController.js` | Do not sell team availability or assume notebook evaluation measures live performance. |

## Risk register

Every row is open until the named role records a passing test or drill, date, version and evidence without personal data. A and B are shared P0 controls. Apply each to the relevant operating context and record signed justification for any inapplicable scenario. C controls block the corresponding service or option. P1 blocks expansion. A deferred feature must stay disabled server-side and in marketing until its own checks pass. Assign a person and backup to each role before launch.

### P0 — feasible supply and a safe home visit

| ID · owner | Failure | Required control and acceptance check |
| --- | --- | --- |
| A1 · Product | Customer expects groceries, unlimited dishes or cleanup | Freeze guest count, portions, ingredients supplied by each side, kitchen equipment, fuel, pets, cleaning and overtime in the accepted quote. Change guest count and require both parties to approve revised time and price. |
| A2 · Trust | Multiple accounts or an unapproved substitute | [3.5A](phase-3-5-chef-identity.md#35a-core-identity) links reviewed accounts to one person and calendar before scheduling implementation. [3.5B](phase-3-5-chef-identity.md#35b-advanced-verification) requires evidence of regional identity assurance and independent payout checks before pilot approval. Keep A2 open until both stages pass. Two accounts for one person cannot reserve twice. A shared household or device alone never triggers a ban. Provide appeal and account recovery. |
| A3 · Trust | Repeated fake requests tie up chefs | Verify customers, limit active holds and repeated no-shows, expire abandoned requests, offer manual appeal. Retry an interrupted request and prove one hold. Confirm another customer can book after expiry. |
| A4 · Dispatch | Same city, wrong address, gated society or inaccessible kitchen | Confirm pin, locality, entrance and access notes. Reject ambiguous pins and out-of-zone routes. Requote a changed address and release the old slot only after safe replacement. |
| A5 · Dispatch | Traffic, parking, last bus, flooding or unsafe late return | Check scheduled road ETA in both directions against chef limits, zone, mode, access time, paid travel and return buffer. Simulate a closed road and a map outage. Stop new uncertain bookings, flag accepted trips and notify both parties. |
| A6 · Engineering | Concurrent orders or calendar edits create travel conflicts | Apply the [Phase 3.6 reservation rules](phase-3-6-capacity-and-scheduling.md) across all linked logins. Serialize reserve, accept, reschedule, reassignment, time off and schedule edits. Recheck neighbors and workload. Race two clients for overlapping starts across accounts. At most one succeeds. |
| A7 · Operations | A chef accepts more work than can be prepared | Estimate duration from menu, quantity, guests, prep and equipment. Enforce setup, cleanup, breaks, daily hours, holidays and booking horizon in the service location’s timezone. Test midnight, a long menu, disabled shift and a late prior job. |
| A8 · Dispatch | Confirmation lost, expired hold accepted, suspension after booking | Check eligibility again at acceptance and departure. Use server time, expiry jobs, idempotent actions and a staffed exception queue. Race expiry with acceptance, suspend the chef, reboot the service and reconcile exactly one outcome. |
| A9 · Safety | Allergen, cross-contact, ingredient spoilage or dietary mismatch | Require explicit chef acknowledgement, ingredient source, cold storage and substitution approval. Decline unsafe requests. Drill a severe allergy report, preserve traceability, stop affected bookings and direct emergencies to local services. |
| A10 · Safety | Harassment, unsafe property, injury, theft or property damage | Establish two-sided check-in/out, emergency contact, rapid exit without penalty, incident intake, evidence limits and insurance escalation. Drill an unreachable customer and a chef needing help during staffed hours. |
| A11 · Operations | Early completion, no-show or coerced confirmation | Require departure, arrival, start and completion events with time checks and independent customer confirmation. Provide an accessible offline support override with reason and audit. A future booking cannot become payable or reviewable. |
| A12 · Support | Late cancellation, service overrun or replacement failure | Define grace periods and who pays for travel, prep and groceries by milestone. Reassign only with consent, equivalent qualifications, feasible ETA and new calendar reservation. Test partial service, declined replacement and no replacement. |

### P0 — money, data and continuity

| ID · owner | Failure | Required control and acceptance check |
| --- | --- | --- |
| B1 · Finance | Hidden fees or outdated price | Apply [Phase 3.7](phase-3-7-pricing-and-unit-economics.md) and version the itemized quote in currency minor units. Include labour, ingredients, travel, parking, taxes, discounts, commission, minimum base and expiry. Show customer total and chef net before acceptance. Tampered totals, expired quotes and stale menus require a re-quote. |
| B2 · Finance | Chef loses money travelling or platform loses money on every booking | Agree distance and time compensation including return, who covers a cancelled trip, and a transparent commission base. Reconcile sample rural-edge, peak-hour and short bookings against the worksheet below. Never count reimbursements as platform income. |
| B3 · Payments | Forged screenshot, wrong recipient, payout account switch or duplicate charge | Choose a legally reviewed settlement model. Bind verified payee and amount to the booking. Reverify changes and pause disputed payouts. Test simultaneous claims, retries, lost responses and stale approvals. Maintain one receipt per settlement. Never request a banking PIN or OTP. |
| B4 · Finance | Unpaid cash, disputed service, partial refund or chargeback | Follow the [Phase 3.8 recovery process](phase-3-8-cancellations-and-refunds.md). Keep service, payment and dispute states separate. Record immutable money movements and reversals. Reconcile daily with independent records where available, disclose direct-payment limits and keep unresolved items assigned. Test refunds after payout, split liability and a missing cash receipt. |
| B5 · Legal | Invalid operating model or misleading protection promises | Use the [Phase 3.9 release checklist](phase-3-9-safety-compliance-and-insurance.md) to obtain applicable India and Maharashtra advice on food safety and licensing, consumer terms, privacy, tax and invoicing, worker arrangements, insurance, payment handling and grievance channels. Document applicability per service. Verify expired documents pause new work. |
| B6 · Privacy | Personal addresses, access codes, email, allergy data or QR assets persist beyond need | Define a field-by-role and booking-state matrix, secure expiring media access and retention deadlines. Test pending, assigned, reassigned, cancelled, completed, blocked and deleted identities across all channels. Verify removal from logs, analytics, exports and old media URLs. |
| B7 · Security | Lost admin access, stolen device or inappropriate support access | Require strong admin authentication, tested recovery, least privilege, revocation and audited sensitive changes. Add dual approval for exceptional payouts. Drill account loss, role change and suspended users on existing sessions. |
| B8 · Privacy | Forgotten data copies or sensitive error traces | Return generic errors and a correlation ID. Restrict diagnostic access. Test malformed requests and provider failures with synthetic markers. Inventory database, uploads, chat, backups and training exports. Test data requests, deletion and justified legal holds. |
| B9 · Support | Harassment, scams, abuse of contact forms or identity disclosure in chat | Provide report, block, moderation, retention and emergency escalation. Test blocked users cannot recontact via another channel. Preserve order support without exposing a personal number. Separate community posts from private booking messages. |
| B10 · Reliability | Socket disconnect, bounced email or missed assignment | Persist notification intent with the event, retry without duplicate side effects, add delivery tracking, language preferences, fallback and a staffed call queue. Disconnect both devices, drop mail and reconnect. Both parties must see the same final state. |
| B11 · Operations | No one handles an exception | Assign a case owner, backup, response deadline, escalation and customer update for each incident. Prioritize safety over refunds. Rehearse shift handover with unresolved cases. Pause sales outside support coverage. |
| B12 · Engineering | Deployment breaks checkout, duplicate jobs or database outage | Require transactional MongoDB, health checks, monitored queues, idempotent retries, coordinated API and UI deploys, rollback and a new-booking pause switch. Restore an isolated backup, reconcile holds and receipts, then rehearse rollback without losing accepted orders. |
| B13 · Security | Secret or provider misuse | Separate development, staging and production identities. Use least privilege and redacted alerts. Complete repository history, CI log and provider access review. Rehearse rotation and token invalidation. Confirm no real delivery to test recipients. |
| B14 · QA | A user cannot access critical actions | Test phone, tablet, laptop, low bandwidth, keyboard, screen reader, large text, location permission denied and regional address input. Both parties must be able to cancel, request help and retrieve receipts without live location. |

### P0 — product-specific pilot checks

| ID · owner | Exposure | Acceptance drill |
| --- | --- | --- |
| C1 · Scheduling | Recurring visits collide with accepted jobs | Race a series and a one-time booking. Commit only explicitly accepted dates. Pause, replace and resume one occurrence across a holiday without changing the others. |
| C2 · Finance | Recurring overbilling | Cancel one occurrence, dispute another and end the series. Reconcile each visit. No charge for unused dates without explicit policy and no silent renewal. |
| C3 · Kitchen | Batch oversell or unsafe handling | Race the last portion, check equipment and safe holding time. Simulate an ingredient recall. Identify and contact affected households only. |
| C4 · Delivery | No courier, unsafe transit or missing recipient | Reserve delivery with the batch. Test self-delivery against the chef calendar. Reject an unsafe retry and assign responsibility for refunds and losses. |
| C5 · Safety | Customer-provided food for delivery | Test intake refusal, late supplies, segregated custody, loss and return. Block unsafe combinations before sale. Never pool customer stock. |
| C6 · Procurement | Unapproved ingredient spending | Test price cap, rejected substitution, spending proof, unused funds, procurement cancellation and reimbursement without duplicate charges. |
| C7 · Finance | Uncollected chef commission or double deduction | Reconcile buyer fee, chef fee, third-party pay, failed collection and reversals separately. Do not rely on the legacy 80/20 estimate. |

### P1 and deferred services

| Owner | Expansion check |
| --- | --- |
| Discovery | Exclude ineligible supply before ranking. Test new users, stale ratings, empty menus, no results, location changes and recommendation outage. Compare exposure, acceptance and fulfilment per zone. Do not monetize ranking without disclosure. |
| Trust | Keep paid reviews separate from testimonials. Review coordinated ratings, retaliatory reviews and repeat complaint patterns. Report sample sizes, verified completion rate and review coverage alongside satisfaction. |
| Finance | Track promo misuse, referral loops, off-platform leakage, chef retention, repeat orders, acquisition cost and payback by cohort. Compare recurring value against support and replacement costs. |
| Dispatch | Load-test peak shifts, transit disruptions, mass cancellations and standby roster exhaustion. Require a fresh staffed capacity and economics review for each new locality. |
| Team services | Reserve every named member atomically across solo and group jobs. One unavailable member must prevent partial confirmation. Test substitutes, member payout splits, team exceptions and individual conflicts. |
| Catering and classes | Define separate kitchen throughput, participant limits, batch traceability, storage, packaging, courier custody, delivery proof and refund rules before advertising. Never reuse the at-home concurrency rule blindly. |
| Product and finance | Keep any paid plan disabled until entitlement, renewal consent, cancellation, proration, failed collection and refunds have been exercised end to end. |

## Dispatch acceptance drill (Pune example)

Use synthetic locations and example timings. A booking interval includes setup and cleanup. Check the previous end plus outbound travel and contingency against the proposed start, then the proposed end plus onward travel and contingency against the next start. At day boundaries use the chef's agreed start and return locations. Use a conservative ETA for the departure time, not straight-line kilometres. Enforce both the chef's limits and the platform's approved zone.

| Scenario | Expected decision |
| --- | --- |
| Wakad ends 11:45. Baner takes 40 minutes plus 15 minutes contingency. | Earliest arrival 12:40. Decline 12:30. Offer 12:45 only if the next trip also fits. |
| Proposed job ends 14:00. Next confirmed job starts 14:30, 45 minutes away plus 10 minutes contingency. | Decline even when inbound travel fits. Preserve the existing job. |
| Two customers request 10:00 and 10:15 for the same person with capacity five. | At-home service reserves the whole professional. Only one overlapping hold may win. |
| Two profiles share a verified professional. One is invited to a team during a solo booking. | Reject the conflict against the shared calendar. Do not flag a separate professional solely for sharing Wi-Fi. |
| Customer moves the address after acceptance. The chef has already departed. | Keep original terms until both agree to a feasible revised quote. Offer support or cancellation with documented travel compensation. |
| Chef is offline, road closes or the home is unsafe. | Preserve access to existing bookings. Dispatch contacts both sides, records an outcome and stops offering infeasible slots. Never require a safety incident to be resolved in person. |

## Pilot economics and stop rules

The examples below illustrate a hypothetical alternative rate structure. Use the Phase 3.1 examples for the proposed fee base. Neither set of rates is approved.

For each booking calculate chef net hourly earnings as service pay plus travel pay and incentives, less commission and actual unreimbursed costs including travel, divided by all working hours including shopping, waiting, travel and cleanup. Count the travel allowance once and deduct the actual travel cost once. Example before taxes: ₹600 service less ₹90 commission plus ₹80 travel allowance less ₹110 actual travel cost leaves ₹480. With three hours committed this is ₹160/hour. Ask chefs whether the result clears an agreed floor.

Platform contribution equals collected commission plus retained fees less variable processing, support, incentives, insurance allocation, replacement, refund losses and any travel subsidy. In the same example a ₹30 platform fee plus ₹90 commission gives ₹120 before costs. At ₹135 variable cost the booking loses ₹15. Test peak travel, no-shows and discounts. Gross booking value is not revenue. Confirm who actually collects the fee in a direct-payment flow.

For the pilot, propose one staffed area, separate caps for single visits, recurring commitments and deliveries based on people, kitchens, courier availability and backup coverage. Record the following by zone, day and shift. Agree denominators, thresholds, sample size and review window before admitting customers.

- Eligible requests, no-match rate, acceptance and confirmed visits fulfilled. Keep customer and chef cancellations visible separately.
- Arrival versus promised window, p50 and p90 travel time, paid and unpaid kilometres, actual work time, disputes and time to resolution.
- Four- or five-star reviews divided by rated orders, rated orders divided by eligible visits, repeat bookings, chef retention and contribution after support.
- Pause affected bookings immediately for unsafe visits, duplicate commitments, private data exposure, unaccounted payments or loss of support coverage. Keep help, refunds and accepted-job coordination available. Record who can stop and restart. Reopen only after containment, reconciliation, a successful drill and named approval.

## Implementation handoff

Use the [Phase 3.10 decision record](phase-3-10-architecture-and-migration.md) for staged migration, test scope and stop conditions.

Start with the service contract and a data-flow map. Separate account, verified person, service offering, versioned zone, calendar block, quote, booking event, payment entry and support case. Preserve old receipts and historical orders. Map legacy chefs to verified identities by review, migrate money with reconciliation and quarantine ambiguous addresses. Run eligibility in shadow mode on synthetic and consented examples, review disagreements, then enable per zone behind a rollback switch.

Maintain a record per gate with ID, owner, backup, version, environment, scenario, expected and actual outcome, redacted evidence, deadline, decision and retest date. The release owner signs off all P0 rows. A passing development report alone cannot close these rows.
