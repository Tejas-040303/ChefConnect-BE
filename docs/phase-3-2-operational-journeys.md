# Phase 3.2 · Who owns each booking, from request to resolution

**Regional design using Pune as the pilot example. Real bookings remain on hold.** The [business model](phase-3-1-business-model.md) defines what is sold. This document defines how each promise passes between people. These are proposed operating rules. The current app does not implement all of them. A row in this document does not close a [readiness check](marketplace-readiness.md).

## How to follow a booking

| Service | Path through the handoffs below | Unit of accountability |
| --- | --- | --- |
| One home visit | Q1 → Q2 → Q3 → G1 or G2 → H1 → H2 → H3 → F1–F3 | One named professional, home and visit |
| Recurring cooking | Q1 → R1 → Q2 → Q3 → R2 → groceries, home visit and finance steps per date → R3 | One series agreement and a separate booking per accepted date |
| Prepared meal | Q1 → D1 → Q2 → Q3 → G2 or G3 → D2 → D3 → D4 → F1–F3 | One customer order linked to portions, batch and delivery leg |

**Handoff rule.** The sender owns the task until the recipient acknowledges it. A sent message alone cannot transfer responsibility. Record the booking or occurrence ID, quote version, actor, event time, acknowledgement, next owner, deadline and case reference. Track service, payment, dispute and notification status separately. Duplicate events must have no second financial or scheduling effect.

**Deadlines.** Use the service location’s dated local time and IANA zone (Asia/Kolkata in Pune). Use server time for expiry. Each quote must state acceptance expiry, grocery cutoff, latest safe departure, promised window and support contact. Delivery also needs pickup and food-specific safety deadlines. Derive them from route, preparation and handling requirements. An unknown deadline, unavailable support owner or infeasible route blocks confirmation. The existing five-minute request timer is a development default. Final time limits and fee rules remain open.

## Seven roles and their limits

| Role | Starts with | Responsible until | Access boundary |
| --- | --- | --- | --- |
| Customer | Verified account, service choice and accurate requirements | Confirms receipt or opens a case, then checks payment and refund records | Own household orders, assigned provider identity and approved contact channel. No private chef address or unrelated payout details |
| Chef | Verified identity, approved menu, calendar and travel limits | Handover, incident report and confirmation of money actually received | Candidate sees coarse area and necessary work constraints. Assigned visitor gets time-limited directions. No unrelated household history |
| Kitchen operator | Approved kitchen, safe menu yields, storage and roster | Batch release, transfer of custody and recall readiness | Order code, portions, allergen controls and ingredient records. No recipient address unless separately assigned delivery |
| Courier | Verified assignment, transport suitability and route capacity | Recipient handoff or acknowledged return/disposal | Assigned pickup, delivery pin, masked contact and handling notes during the leg. No customer health notes, chef earnings or other orders |
| Dispatcher | Eligible resources, travel estimates and live exception queue | Every active job has a feasible plan or a named support owner | Assignment and route data only. Cannot override food safety, change prices or mark a payment settled |
| Support | Case ID, affected booking and minimum necessary evidence | Resolution communicated, money tasks acknowledged and appeal path provided | Case-scoped access with audited reveals. Cannot silently confirm service or authorize its own exceptional refund |
| Finance and administration | Verified payees, quote, payment attempts and audit trail | Reconciliation, reversals and outstanding balances assigned | Finance sees necessary transaction records. Admin manages role grants separately. Exceptional payouts require a second approver |

One person may cook and deliver only with both permissions and both calendar reservations. A role change never grants access to another person's history. Reassignment revokes the previous assignment immediately, including cached views, notification links and later socket updates.

## Shared intake and confirmation

| ID | Sender → receiver and deadline | What the receiver confirms | Failure owner, notice and recovery |
| --- | --- | --- | --- |
| Q1 | Customer → dispatch before any offer | Service, portions, kitchen requirements, dietary constraints, groceries, time, validated pin and access needs. Candidate gets only coarse travel details | Dispatch explains missing inputs or infeasible area to customer. Offer alternate times or decline without charge |
| Q2 | Dispatch → customer and assigned providers before acceptance expiry | Hold all required resources together. Customer sees itemized total, cancellation terms and recipient of each payment. Providers see scope, compensation, net earnings and commitments | Dispatch releases every temporary block on decline or timeout, voids any authorization through finance and notifies everyone. A late acceptance needs a new quote |
| Q3 | Dispatch → all participants before procurement or departure | Recheck identities, quote version, support coverage, route, calendars and both sides' consent. Confirm once and send reference and next deadline to each participant | If confirmation delivery fails, dispatch checks the stored result, retries notification and contacts unreachable participants. Never create a second order. Do not dispatch an unacknowledged assignment |

### Groceries — one choice per occurrence

| ID | Sender → receiver and deadline | Evidence | If it fails |
| --- | --- | --- | --- |
| G1 | Chef → household before the shopping cutoff | Measured list, advance preparation and equipment. Household confirms readiness before departure | Chef flags gaps to dispatch. Offer a revised menu or time with fresh consent. Support reviews unavoidable cost |
| G2 | Customer → chef or kitchen before purchase | Approved items, budget, funding source, procurement fee and substitution policy. Buyer receives itemized receipts or confirmation that groceries are included | Provider stops at cap or changed allergen. Notify customer and support. No approval means no extra purchase. Finance returns unused advances and reconciles approved spend once |
| G3 | Customer → assigned collector → kitchen by intake cutoff | Order-specific custody record, intake inspection, sealed storage and agreed return plan. Kitchen acknowledges each transfer | Kitchen isolates rejected stock, alerts support and customer, and records return or authorized disposal. Never pool supplies, convert to paid procurement silently or cook unsafe food |

## Single home visit

| ID | Sender → receiver and deadline | Evidence and customer notice | If it fails |
| --- | --- | --- | --- |
| H1 | Dispatch → chef by latest feasible departure | Confirm route, access, grocery readiness and next commitment. Release visit directions and notify household of ETA | Dispatch alerts both parties to delay. Offer revised timing or a qualified replacement with consent. If neither fits, cancel and refer travel and refund decisions to support |
| H2 | Chef ↔ household before starting | Verify assigned person, safe kitchen, ingredients and agreed work. Record arrival separately from start. Use an assisted confirmation if connectivity fails | For no access, dispatch records contact attempts and applies the disclosed wait limit. For danger, leave immediately. No completion or payment claim from arrival alone |
| H3 | Chef → household by agreed finish | Hand over portions and storage guidance, complete agreed cleanup and record customer acknowledgement or dispute. Dispatch rechecks the next trip before any extension | Decline unapproved extras. Support reviews partial work or missing acknowledgement. Free the calendar when the chef actually leaves, independently of the money dispute |

## Recurring home cooking

| ID | Sender → receiver and deadline | Evidence and customer notice | If it fails |
| --- | --- | --- | --- |
| R1 | Customer → dispatch before series quote | Expand exact service-local dates, holidays, menu, ingredient mode, fees and visit IDs. Check every date against home, shopping, kitchen and delivery work | Dispatch identifies conflicting dates. Present an explicit revised set. Never silently reserve or charge a subset |
| R2 | Dispatch → household and chef before each visit cutoff | Reconfirm eligibility, changes, access and groceries. Apply G1 or G2 and H1–H3 per visit. Changes specify one date or eligible future dates | Pause releases eligible dates and stops their charges. Resume requires a new availability check. Substitute only with consent. One disputed visit does not cancel unrelated visits |
| R3 | Finance → household and chef at series end or termination | Statement lists each visit, skipped dates, credits, disputes and balance. Send renewal offer separately | Finance assigns discrepancies by visit ID. No automatic renewal, reused payment approval or rewriting past receipts |

## Prepared-meal delivery

| ID | Sender → receiver and deadline | Evidence and customer notice | If it fails |
| --- | --- | --- | --- |
| D1 | Dispatch → kitchen and courier before quote | Check kitchen capacity, safe yield, intake mode, pickup, travel and handover deadline. Identify self-delivery or assigned courier | Dispatch withholds the offer if a single resource is missing. Portions alone cannot establish delivery availability |
| D2 | Kitchen → dispatch before preparation and again at packing | Confirm G2 or G3, batch ID, ingredient source, allergen controls, packaging and safe handover deadline. Notify customer when preparation begins | Kitchen stops affected orders, isolates unsafe stock and alerts dispatch. Support contacts affected households. Finance tracks loss separately from refunds |
| D3 | Kitchen → courier before pickup cutoff | Both confirm order code, seal, safe transport conditions and custody time. Notify recipient of current ETA and release only assigned delivery details | Kitchen retains custody until acknowledgement. Dispatch reassigns only within the remaining safe window. If infeasible, stop the trip and offer safe replacement or refund |
| D4 | Courier → recipient before the earlier of safety deadline and approved delivery window end | Confirm recipient and handoff, record proof and revoke access. Send receipt or exception notice | Courier contacts dispatch for absence, damage or mismatch. Never leave unattended. Dispatch owns safe retry, return or disposal. Support opens a case and finance reconciles affected charges |

## Settlement and support across every service

| ID | Sender → receiver and deadline | Evidence and notice | Failure and reversal |
| --- | --- | --- | --- |
| F1 | Service provider → customer after verified handover or reviewed exception | Show accepted quote, adjustments, payee and prior attempts. Customer confirms or disputes each due amount | Support owns disputed lines. Pause reminders for those lines. Never request a banking PIN, bank OTP or duplicate transfer |
| F2 | Customer or payment provider → finance on each payment attempt | Match amount, recipient and unique reference. Notify customer and provider of pending, acknowledged, failed or reconciled outcome | For unknown outcomes check existing attempt before retry. Separate a direct chef acknowledgement from provider settlement. Changed payee requires verification and renewed consent |
| F3 | Finance → customer, provider and assigned case owner at daily reconciliation and each reversal | Separate labour, groceries, travel, delivery, both platform fees, discounts, taxes and refunds. Issue each party only its own statement | Match reversal to original charge and recipient. The platform can directly reverse only money it controls. Assign external recovery, retain prior entries and notify affected parties until reconciled |

**Worked case.** A customer pays ₹680 directly to the chef and ₹30 to ChefConnect. A ₹60 chef commission remains unpaid. Record the ₹30 collection and ₹60 receivable separately. Finance follows up with the chef. The customer owes nothing further. If a provider already split the same ₹710 into ₹620 and ₹90, do not issue a second commission invoice. These figures illustrate the [Phase 3.1 example](phase-3-1-business-model.md), not approved prices.

### Exception routing

- **Immediate danger or suspected illness.** Anyone can stop work, leave and seek local emergency assistance immediately. Support alerts the safety lead, pauses affected assignments or batches and restricts evidence. Kitchen traces other recipients. Finance freezes disputed collections. A named safety reviewer must clear resumption. No wait timer, rating or code may prevent exit.
- **At risk of missing a window.** Dispatch owns the case when the ETA first exceeds a commitment. Tell both sides what changed, available choices and the next update time. No response by the last feasible decision point means no unsafe dispatch. Notify support and record actual travel or procurement already incurred.
- **Payment, refund or conduct dispute.** Support acknowledges with a reference, assigned owner, next update and appeal path. Finance records the eligible amount, payer, authority and due date. A second reviewer checks exceptions. Keep unresolved external recovery visible even if the service ticket is closed.
- **No acknowledgement or outage.** Route to the shift backup before the next deadline. If unstaffed, stop new confirmations and keep help available for active jobs. Use the approved fallback channel with a reference only. On recovery, reconcile the event log before resending, reassigning or collecting. Shift change requires acknowledged transfer of all open cases.

## Proposed acceptance drills

Use synthetic identities and clocks. For each drill retain a redacted event timeline, access decisions, calendar changes, notices and ledger entries. References identify the [readiness controls](marketplace-readiness.md) to exercise. These scenarios are specifications, not reports of executed tests.

| Drill | Required observation | Controls |
| --- | --- | --- |
| Change the guest count, kitchen equipment and grocery budget after acceptance | Reject stale quote, obtain fresh consent, preserve original and return unused advance | A1, B1, C6 |
| Submit overlapping work from two profiles and a repeated customer request | One professional calendar, one hold per request, no double allocation, explicit duplicate resolution | A2, A3, A6 |
| Move a Pune pin across town during a road closure and lose connectivity | Recheck both trips, protect the next visit and issue one delay update on recovery | A4, A5, A7, B10 |
| Race chef suspension against confirmation, then simulate a replacement | Old assignment loses access, replacement needs consent, no double charge or automatic penalty | A8, A12, B6 |
| Discover an allergen change, unsafe entry or an early completion attempt | Stop safely, prevent premature collection and provide assisted escalation | A9, A10, A11 |
| Pause one visit and dispute another in a series of four | Unaffected dates stand. Show four independent outcomes and reconcile earned and reversed amounts | C1, C2 |
| Sell the last portion twice while a courier fails to arrive | One valid allocation, no unsafe delivery and one owner for replacement costs | C3, C4 |
| Reject untraceable customer stock and recall a separate batch | No pooling, trace recipients, notify only affected households and preserve custody evidence | C5, A9, B6 |
| Replay a payment result, miss commission and reverse a partial charge | No duplicate debit. Separate actual cost, entitlement, collection and outstanding balance | B2, B3, B4, C7 |
| Expire a kitchen credential and request an exceptional payout during staff handover | Stop new work, verify permissions, retain audit record and require independent approval | B5, B7, B11 |
| Report abusive chat, revoke access and request erasure | Block contact, restrict retained evidence, keep assisted support accessible and verify data handling | B8, B9, B14 |
| Restore after outage and rotate a test credential with transactions pending | No duplicate orders or receipts, no secret in reports, active cases reconciled before restart | B12, B13 |

## [Phase 3.3 location handoff](phase-3-3-location-serviceability.md)

Define which address fields to collect, who sees each one, when access starts and ends, how a user corrects a pin without GPS and how to test serviceability for a home visit, grocery collection and delivery. For each leg pass the origin and destination references, earliest departure, latest arrival, transport mode, access time and any subsequent commitment. Return a feasible window or a reason to decline. Recheck after any change. Phase 3.4 will price and time these legs.

Before launch, assign named shift leads and backups, approve response and escalation deadlines, choose the delivery operator, validate handling limits, and approve the fee, cancellation and refund policies. Until then these handoffs remain proposed.
