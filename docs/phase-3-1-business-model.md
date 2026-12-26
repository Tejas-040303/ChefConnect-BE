# Phase 3.1 · ChefConnect business model and service boundaries

**Planning document. Real bookings remain on hold.** This is a product decision record for the Pune pilot. It does not change checkout, authorize charges or replace customer terms, insurance, legal or tax advice.

## What the current application does

Reviewed at [f5e8f56](https://github.com/Tejas-040303/ChefConnect-BE/commit/f5e8f56).

| Evidence | Current behavior | Required decision before opening sales |
| --- | --- | --- |
| [Booking form](../frontend/src/Components/Customer/BookThisChef.jsx) and [reservation service](../backend/services/booking.js) | The form sends quantity one per selected dish. Both sides add ₹30 per guest-hour to dish prices. Customers choose duration. | Define the portion yield, labour included and who supplies groceries. Do not charge for the same labour twice. Derive time from scope. |
| [Booking service](../backend/services/booking.js) | Pending requests expire after five minutes or at service start, whichever comes first. Availability is checked by shift start and order count. | A request is provisional. Confirm only after checking the person's full calendar, route and visit requirements. Expiry must release capacity and any payment hold. |
| [Homepage](../frontend/src/Pages/Comman/Home.jsx) and [payments](../backend/services/payments.js) | Customers pay the chef directly. The chef confirms the claim. | Separate chef receipts from platform collections. Acknowledgement does not establish an independent bank settlement. |
| [Admin estimates](../backend/controllers/Admin/adminExpenseSheetController.js) | Estimated chef and admin shares use 80/20. An assumed tax rule is also present. | Neither an estimate nor a booking is evidence that the platform collected money. Replace assumptions before reporting real revenue. |
| [Membership](../frontend/src/Pages/Comman/Premium.jsx) and [Teams](../frontend/src/Components/Customer/ChefCollaborations.jsx) | Paid plans and team bookings are previews. | Keep unlaunched products out of checkout, APIs, invoices and marketing commitments. |

## Decision principles

1. A quote must identify the person doing the work, the location type, the promised result and each party's costs. A verified badge must state what was checked.
2. One professional has one calendar across all accounts and services. Paid hours, travel, breaks, setup and cleanup must fit. Never increase physical capacity by adding accounts.
3. Give customers the full price and chefs their net payment before either agrees. A material change requires fresh consent from both. Keep the original quote and booking history.
4. Dispatch must be able to refuse an unsafe or impossible request even if the customer is willing to pay more. Show alternatives or a clear reason. Never silently substitute a person or ingredient.
5. Start with a staffed, bounded Pune area. Expansion depends on actual trip times, backup supply, support cost and repeat use. A city name or straight-line radius cannot establish feasibility.

## Decisions confirmed by the project owner

The Pune pilot covers **one-time at-home cooking, recurring household cooking and prepared-meal delivery**. Customers choose between supplying ingredients and having the chef procure them. Both customer and chef contribute to platform revenue. Split fees do not imply equal percentages. No rates, payout provider, zone, service hours or cancellation penalties have been approved.

The three categories have separate readiness checks. All are in scope. Each must remain unavailable until its checks pass. ChefConnect coordinates discovery, quotes, bookings, support and reconciliation. Before taking real orders, identify the contracting service provider, seller of food, applicable licences, receipt issuer, payment recipient and responsible party for each service with qualified advisers.

| Product | Unit sold and promise | Resource to reserve | Evidence of fulfilment |
| --- | --- | --- | --- |
| One-time home visit | Named professional cooks an agreed menu and portions in one household kitchen | Person, preparation and shopping time, travel in both directions, setup, cooking and cleanup | Arrival, start, handover and customer confirmation or reviewed exception |
| Recurring household cooking | A named chef and household agree on specific dated visits and menus | Each occurrence reserves the same professional calendar as single visits | Separate service record, charge, dispute and receipt per occurrence |
| Prepared-meal delivery | Agreed portions from an approved kitchen delivered within a quoted window | Cook, kitchen batch, ingredients, packaging, safe holding time and delivery capacity | Batch record, pickup, custody and recipient handover or documented failed delivery |

One professional has one calendar even when operating a kitchen. Multiple servings can share a verified batch. A chef cannot count the same time toward an in-home visit, supervised batch or self-delivery. A separate courier has a separate calendar. A repeat purchase is not a recurring contract unless the customer explicitly chooses scheduled visits.

Private events, catering, team bookings, public classes, customer pickup, paid memberships, instant dispatch and unlimited subscriptions remain outside the first pilot. Unattended home entry, childcare, clinical diets and guaranteed allergen-free claims are excluded. Cuisine preferences do not establish allergen safety. Sell only menus with tested effort, quantities, equipment and safe yield.

## Home visits

### Who does what

| Stage | Household | Chef | ChefConnect |
| --- | --- | --- | --- |
| Before acceptance | Supply locality, menu, portions, dietary constraints, equipment and access conditions | Provide itemized grocery quantities, equipment, preparation requirements, expected time and price | Verify eligibility, check travel on both sides, show coarse location and reserve one calendar temporarily |
| After confirmation | Provide agreed groceries if selected, confirm receipt of the list and provide safe water, fuel, utensils, refrigeration, building access and an adult contact | Procure groceries if selected, retain receipts, confirm readiness, arrival window, ingredients and travel | Release only necessary details to the assigned person at the agreed time, provide support contact and record changes |
| At the home | Confirm identity before entry and disclose hazards | Check ingredients and kitchen, decline unsafe work, prepare agreed dishes, clean used utensils and work surfaces, hand over food and leftover guidance | Record arrival, start, exceptions, consent and handover. Offer an assisted alternative when a phone or network fails |
| After service | Confirm or dispute what was delivered and pay the agreed recipient | Acknowledge actual payment, report discrepancies and retain the service record | Provide itemized receipts, reconcile each payee separately and handle complaints including safety incidents |

General house cleaning, washing unrelated dishes, table service, serving staff, unquoted grocery runs and additional hours are excluded. The customer retains groceries and leftovers. A request for extra work is optional for the chef and requires a revised quote and a feasible calendar. No cash surcharge at the door.

## Shared operating rules for exceptions

| Event | Immediate response | Financial boundary proposed for review |
| --- | --- | --- |
| Request expires, chef declines or route fails before acceptance | Release hold and offer eligible alternatives | No charge for an unaccepted request |
| Chef cancels or cannot arrive safely | Contact customer, offer a qualified replacement with explicit consent or cancel | No charge for unperformed work. Reverse eligible platform charges. Never promise a guaranteed replacement |
| Customer unavailable after departure | Record attempts, use a support-supervised wait, then permit departure | Only a previously disclosed, capped, documented travel or cancellation amount may apply. No automatic full charge |
| Missing ingredients, unsafe kitchen or changed menu | Pause, agree on a safe alternative or stop. Recheck time and total | Charge only agreed, support-reviewed items. No unilateral substitutions or extra fees |
| Threat, harassment, injury or suspected food illness | Prioritize safety and local emergency assistance. Permit immediate exit. Escalate and preserve minimum evidence | Suspend automated penalties and disputed collections pending review. Never require confrontation or a completion code to leave |
| Partial service, disputed payment or duplicate claim | Open one case, preserve the quote and attempts, pause collection reminders and assign an owner | Reconcile evidence before retrying. Identify which party can reverse each payment. A platform refund cannot reverse money paid directly to a chef |

Phase 3.8 must set wait times, cancellation cutoffs, caps, proof requirements, refund deadlines and who funds losses. Until approved and disclosed, no automated penalties apply.

## Recurring household cooking

Proposed pilot structure: a fixed series of dated visits, priced per visit, with no automatic renewal. A series is a scheduling agreement, separate from a paid membership. Use Asia/Kolkata time and show actual dates, holidays, menu rotation, ingredient choice, visit price, total commitment and last service date before acceptance.

- Check every date against the professional's identity, trips, rest periods and kitchen commitments. If one of ten dates conflicts, offer a revised nine-date proposal or alternative dates. Never silently charge ten or reserve nine. Confirm the exact accepted set atomically.
- Version the series and give each occurrence its own ID. A pause releases only eligible future dates and stops their charges. A resumed date must pass availability again. Never move a confirmed booking belonging to another customer.
- Allow changes to one date or all eligible future dates. A permanent change, different chef, revised fee or changed menu requires a new offer. Preserve completed visits, amounts and receipts. A replacement must meet the same safety and dietary requirements.
- At the end of the series show fulfilled, skipped, cancelled and disputed visits with a balance for each party. Renewal requires a fresh quote. If prepayment is later approved, define unused-balance and refund treatment before enabling it.

## Prepared-meal delivery

Proposed pilot structure: scheduled delivery from a verified kitchen, with a named delivery operator on every quote. The pilot still needs a decision on chef delivery, a logistics partner or both. No unassigned dispatch, undisclosed subcontractor or automatic switch to customer pickup.

1. The kitchen declares service zone, cutoffs, batch yield, storage, allergen controls, preparation duration and packaging. Verify applicable registration, insurance and training before listing. A batch is a particular menu, kitchen and production window.
2. Reserve portions and a feasible delivery leg together. Calculate the latest safe handover from preparation, holding, packaging, transport and food-specific safety rules. Decline if the route cannot fit. A kitchen with servings left but no safe delivery capacity is sold out.
3. Record ingredient source, batch, packaging integrity, applicable temperature checks, pickup and handoffs. Share just the necessary recipient details with the assigned courier. A self-delivering chef cannot start a conflicting home visit.
4. Confirm receipt independently of payment. If late, damaged, unsealed, misdelivered or outside the safe window, stop handover where necessary, notify support and offer a safe replacement or refund under the agreed policy. Do not silently leave food outside or recirculate returned food.
5. For suspected illness, isolate related stock, stop affected batches, identify all recipients, escalate under the safety plan and record disposition. Reopen only after documented clearance.

## Ingredient choice across all three services

The customer chooses per order or recurring occurrence. Show whether the chosen chef and kitchen can support the option before accepting payment. Never switch procurement mode automatically.

| Choice | Home visits including recurring | Prepared delivery |
| --- | --- | --- |
| Customer supplies | Chef provides measured list, advance preparation, storage and equipment requirements. Customer confirms availability. Inspect before cooking. | Use a separate, traceable order with agreed pickup or intake cutoff, transport owner, chain of custody and segregated storage. Never pool customer stock in shared batches. |
| Chef procures | Customer approves list, spending cap, shopping time and procurement fee. Reserve the trip and reconcile receipts. Return unused customer-funded stock by agreement. | Show ingredient cost included in the meal or an agreed separate reimbursement. Record supplier and batch. Never charge included groceries twice. |

For customer-supplied delivery, accept only categories covered by a documented kitchen intake policy, safety assessment and applicable legal review. Reject untraceable, opened or unsafe items under that policy. If safe intake is unavailable, explain this before checkout and offer a different kitchen or a separately consented chef-supplied quote. No silent fallback.

For chef procurement, show who advances funds, what happens to unused amounts, what is non-returnable and who owns leftovers. Any over-cap spend, substitution or new allergen requires approval before purchase. If unreachable, pause or apply the pre-agreed cancellation path. Keep shopping labour separate from reimbursement. Minimize personal data on receipts.

## Split fees and payment responsibilities

Proposed base: agreed cooking labour for home visits and the disclosed meal sale price for delivery. Exclude separately itemized grocery reimbursement, travel, logistics, taxes and tips from the commission base. Included ingredients in a meal price are a kitchen cost. Compare kitchen margins against a preparation-only fee base before fixing rates. Calculate and store money in integer paise with one published rounding rule per charge.

- **Customer total** = base + separate groceries + travel or delivery + approved extras + customer platform fee + applicable tax − customer discounts.
- **Chef entitlement** = base − chef commission + chef-funded reimbursements + chef travel or delivery pay + applicable incentives. A courier's fee belongs to the courier. Deduct the chef's actual costs to measure earnings.
- **Platform gross fees** = customer platform fee + chef commission. Track collected, outstanding and reversed amounts separately. Subtract processing, subsidies, support, refunds borne, fraud losses and other variable costs to measure contribution.
- Show the customer total and chef net before acceptance. Identify who funds each discount, including promotions and recurring discounts. Never deduct the chef fee twice or call reimbursements revenue.

### Worked examples for discussion only

Assume 5% customer fee and 10% chef commission solely to illustrate accounting. Examples omit taxes, incentives and discounts. Actual rates require pilot research and approval.

| Example | Customer pays | Chef receives before own costs | Courier | Platform gross fees |
| --- | ---: | ---: | ---: | ---: |
| One visit, ₹600 labour, customer groceries, ₹80 chef travel | ₹710 | ₹620 | ₹0 | ₹90 |
| Four identical visits, chef reimbursed ₹300 groceries per visit, shopping included in labour by agreement | ₹4,040 | ₹3,680 | ₹0 | ₹360 |
| ₹400 meal including ingredients, ₹60 independent delivery | ₹480 | ₹360 | ₹60 | ₹60 |

The four visits cost ₹1,010 each. If one is cancelled before procurement without penalty, three fulfilled visits cost ₹3,030. For the single visit, ₹620 less ₹80 actual travel over three working hours gives ₹180 per hour before other costs. If support and other variable platform costs are ₹100, the platform loses ₹10 despite collecting ₹90. Test this at peak traffic and low order density.

**Collection is unresolved.** In the first example, if the customer pays the chef ₹680 directly and ChefConnect ₹30, the chef owes ₹60 to ChefConnect. Until collected, that ₹60 is outstanding. If a reviewed provider instead splits ₹710 into ₹620 and ₹90, never invoice the chef again. Direct cash or UPI cannot be assumed to support automatic deductions or reversals. Decide the collection path, unpaid balance limits, invoice ownership, tax treatment and refund authority before processing real payments.

## Go/no-go examples

| Scenario | Expected result |
| --- | --- |
| A Wakad visit finishes at 11:45 and the next needs 40 minutes travel plus 15 minutes contingency | Earliest feasible arrival 12:40. Reject 12:30 regardless of the customer paying extra. Also check the next onward journey. |
| A chef is offered a recurring Tuesday visit during a kitchen batch | No double allocation. Offer explicit alternatives and preserve existing commitments. |
| Two buyers request the last meal or one courier slot | Only one feasible reservation wins. A failed transaction releases both resources. |
| Customer groceries arrive late or an ingredient changes | Reassess safety, price and time. No unapproved spend, substitution or unsafe preparation. |
| A courier fails after preparation | Escalate within the safe window. If no safe alternative exists, stop delivery, record the loss and reconcile each party. |
| Chef is paid directly, customer fee succeeds, commission collection fails | Preserve the service receipt, track chef balance and do not debit the customer twice. |
| Customer disputes one of four visits | Isolate that occurrence and preserve other receipts. No blanket completion, cancellation or refund. |

## Handoff to Phase 3.2

The service mix, ingredient choice and two-sided fees are decided. Draw separate customer, chef, kitchen, courier, dispatch, support and finance journeys. For each handoff specify actor, data visible, deadline, failure owner, notification and reversal. Resolve the following before the relevant service opens.

| Owner | Decision still needed |
| --- | --- |
| Operations | Pilot zone, staffed hours, advance notice, chef workload, travel limits and backup coverage |
| Kitchen and safety | Eligible menus, intake exclusions, food-specific limits, emergency handling, responsibility for loss and retrieval |
| Dispatch | Delivery operator, proof of handover, safe retry limits, insurance and failed trip costs |
| Product | Series length, substitutions, pause notice, procurement funding, supported languages and assisted booking |
| Finance and legal | Fee rates and caps per service, collection method, taxes, licences, refunds and minimum viable net earnings |

The [operational register](marketplace-readiness.md) applies alongside this record. No service opens merely because the design is documented.
