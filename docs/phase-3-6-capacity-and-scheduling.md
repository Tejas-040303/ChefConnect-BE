# Phase 3.6 — Chef capacity and intelligent scheduling

**Design for review.** [Phase 3.5A](phase-3-5-chef-identity.md#35a-core-identity) is required for implementation. Advanced verification can follow under the existing pilot gates. All numerical examples below are test fixtures. No regional hours or food safety limits are approved here.

At d79c923 the [booking service](../backend/services/booking.js) checks an account, date and shift start against maxOrders. Preserve its transaction and expiry protections. Keep any configured order cap as an additional ceiling. A free place under that cap alone cannot establish availability.

## Build a plan for each occurrence

1. Resolve the service location, local date, promised arrival or meal-ready window, menu version, portions, guests, special handling, ingredient source and required roles. Validate portions against recipe yield and guest requirements. Calculate work on the server. A customer-supplied duration cannot shorten the plan.
2. Expand each recipe into ordered tasks with prerequisites, active or supervised minutes, required skills, equipment units, yield, food safety deadlines and cleaning rules. Include shopping, receiving, setup, plating, packaging, handover and cleanup where applicable. Reject unknown kitchen capabilities or missing safe estimates pending review.
3. Compute runs as ceiling(required portions / validated yield per run). Reserve fixed setup once per compatible group, per-run work for each run and per-guest tasks for each guest. Separate incompatible allergens and include validated cleaning between runs. Decline if separation cannot be guaranteed.
4. Schedule each task after prerequisites at the first interval when all required resources fit. Use earliest safety deadline then stable task ID for ties. Serialize work by one chef. Only validated unattended steps may release that person while the appliance remains occupied. Supervision, safety checks and required presence block the chef. Try approved alternative task orders before offering another slot.
5. Add [travel and access](phase-3-4-travel-time-and-cost.md) from the preceding commitment and through the next commitment or safe return. Replace affected connecting legs once. Include preparation lead time, uncertainty, waiting and rest. Recheck the entire affected itinerary including adjacent days.
6. Check each candidate against eligibility, shifts, resource limits and deadlines. Offer feasible starts within the requested window first, then nearby alternatives with consent. Order equal matches by least added travel, then earliest start and stable ID. Keep the chosen time explicit. If a bounded search runs out of candidates, offer manual review without promising a slot.

### Worked example — six guests

A household has one suitable burner and one chef. Setup takes 10 minutes. Curry yields four portions per run and requires 20 supervised minutes per run. Rice takes 20 supervised minutes for six portions. Plating takes one minute per guest and cleanup takes 14 minutes.

| Task | Resource | Time |
| --- | --- | --- |
| Setup | Chef | 10:00–10:10 |
| Curry, two runs | Chef and burner | 10:10–10:50 |
| Rice | Chef and burner | 10:50–11:10 |
| Plating | Chef | 11:10–11:16 |
| Cleanup | Chef | 11:16–11:30 |

The meal is ready at 11:16. The chef is free to leave at 11:30. A second burner alone cannot shorten supervised work. A 10:30 visit conflicts even with maxOrders set to five. With 40 minutes of travel and 15 minutes of access and reserve, arrival at the next home is possible from 12:25. On a 15-minute grid offer 12:30 if rest and onward travel fit. To serve by 11:00, start setup by 09:44, or 09:30 on that grid, subject to food holding limits.

## What consumes capacity?

| Resource | Reservation rule |
| --- | --- |
| Professional | One calendar across accounts, kitchens and services. Reserve each distinct team member for their own itinerary. Home visits require exclusive attendance throughout |
| Kitchen and equipment | Reserve units by physical kitchen and resource ID across all chefs. At every interval boundary, total demand must stay within usable capacity after maintenance and outages |
| Prepared meal batch | Reserve the production block once per approved batch. Additional orders consume remaining portions, packaging, storage and delivery capacity. Replan if quantity changes the work block |
| Ingredients and delivery | Deduct held and committed inventory once. Reserve a qualified courier, vehicle capacity and route through handover. A self-delivering chef uses the same person calendar |
| Recurring household service | Expand the finite series into dated occurrences. Validate holidays, menus, travel and limits on every date. Confirm exactly the accepted set together. Offer a revised proposal if any date fails |

For a batch of 12 portions with seven confirmed and three held, two remain. A request for three fails. Even two must fail if the courier arrives after the safe handover deadline. If two customers compete for the last two portions, exactly one can reserve both.

## Hours and rest

Version regional policy for slot grid, booking horizon, advance notice, maximum continuous duty, minimum qualifying break, daily and rolling hours, minimum rest between shifts and maximum consecutive days. Apply the strictest applicable legal, platform and personal limits. Missing required limits block new offers. Time off, holidays and closures override recurring availability.

Use service-local IANA time for advertised windows and a consistent approved duty timezone per person for workload accounting. Store UTC instants and explicit offsets. Reject nonexistent times and disambiguate repeated hours. Split daily totals at local midnight while carrying continuous duty and rolling totals across midnight and region changes. Count actual elapsed time once across overlapping tasks. Include work, travel, required waiting and supervision. A break must be uninterrupted and free of obligations.

For a fixture with a four-hour continuous limit and 30-minute break, duty from 08:00 to 11:30 leaves 30 minutes. A 55-minute onward block cannot fit uninterrupted. With a safe break from 11:30 to 12:00, recompute the departure route. If its duration stays 55 minutes, earliest grid arrival becomes 13:00. A 30-minute drive cannot count as the break.

## Hold, accept and release

A search result reserves nothing. A hold blocks all required resources for a bounded time. A confirmed assignment stays reserved until completed or explicitly released. Distinguish expired, declined and cancelled outcomes for support and reconciliation.

- Store occurrence ID, plan and quote versions, resource IDs, quantities, UTC intervals, status, server expiry and request key. Use half-open intervals. Process releases before starts at the same instant. Touching tasks fit only when transition, cleanup and travel are already covered.
- Start with the existing five-minute request window, capped by quote expiry and the earliest required dispatch or work cutoff. Reject an elapsed cutoff. Display server expiry to both parties. Limit active holds and retries by verified customer. Replaying the same request returns its prior result without extending expiry. Reject changed content under the same key.
- Compute external route estimates before opening the database transaction. Inside it, verify freshness and conditionally advance version records for every affected person, kitchen, batch, inventory item and courier in stable order. Include old and new resources for changes. Recheck eligibility, live holds, neighbors, workload and available units. Commit the entire plan, allocations and notification events together. Retry conflicts from fresh data with a bounded retry limit. Never fall back to independent writes.
- At acceptance repeat the checks, excluding the converting hold from competing demand. Convert only a pending hold with server time strictly before expiry and all required approvals. Expiry wins at equality. Competing terminal transitions require the same pending version. Treat expired holds as inactive even before cleanup. Release reservations and reconcile any payment authorization exactly once using durable, retryable events.
- On restart reconcile stale holds, missing notifications and payment outcomes. If calendar integrity is uncertain, pause affected new bookings and alert dispatch. Never discard confirmed assignments during rollback.

## Changes during service

| Event | Required outcome |
| --- | --- |
| Customer changes time, address, menu or guests | Recompute work, travel, price and consent. Keep the original reservation until an atomic swap succeeds. Account for shared resources once and reserve any additional demand. On failure retain the original |
| Chef edits a shift, adds leave or loses equipment | Serialize against holds and bookings. Reject routine edits that invalidate commitments. Emergency closure blocks new work immediately and opens a case for every affected visit |
| Earlier job overruns, road closes or chef falls ill | Update predicted release, check all downstream commitments, notify affected parties and offer safe alternatives. Require consent and fresh checks for reassignment. Never compress safety tasks or mandated rest |
| One order in a batch cancels | Release only its unused allocation. Preserve work and supplies consumed and the remaining customers' production and delivery plan |
| Series paused or resumed | Release eligible future dates only. Recheck each resumed date and obtain a new agreement for changes |
| Completion or cancellation | Record actual times, reconcile unused resources and recalculate adjacent travel and pay. Keep required cleanup and return blocks until discharged |

Show customers feasible times, meal-ready estimates, expiry and non-sensitive reasons for alternatives. Give chefs a timeline of work, travel, breaks and remaining capacity. Dispatch sees affected bookings and escalation deadlines. Never expose another household's address or booking details in a conflict message.

## Evidence required before rollout

Automate these scenarios alongside [existing booking tests](../e2e/booking.test.cjs) on transactional MongoDB with controlled time and route fixtures.

| Scenario | Pass condition |
| --- | --- |
| Worked menu, changed quantity and shortened client duration | Six guests require 90 minutes on site. An extra run extends the plan. Shorter input cannot bypass it |
| Two linked logins race for overlapping visits with different starts | Exactly one succeeds. A travel-only conflict also blocks the second |
| Two distinct chefs compete for one burner or a shared team member | One allocation succeeds. A failed team request leaves no partial reservations |
| Last portions, courier failure and cancellation | No oversell, no stranded allocations and no unsafe handover |
| Rest example, overnight work, repeated clock hour and holiday | Correct elapsed duty and local dates. No reset by crossing midnight |
| One of ten dates conflicts | No partial series. Only an explicitly accepted revised set can commit |
| Retry, expiry versus acceptance and process restart | One outcome, one allocation or release and no duplicate payment action |
| Concurrent shift edit, failed reschedule and late prior visit | Original booking protected, conflicting new work blocked and exception routed to dispatch |
| Suspension or stale route before acceptance | No confirmation until eligibility and itinerary are valid |

Compare predicted and actual task times by menu, equipment and region. Track late starts, missed breaks, contention, expired holds and manual overrides. Pause affected scheduling on double reservations, unsafe capacity or rest violations. Require evidence against [A3 and A6–A8](marketplace-readiness.md) before rollout.

**[Phase 3.7 handoff](phase-3-7-pricing-and-unit-economics.md).** Supply versioned labour minutes by role, travel and waiting, batch yield and allocated costs, equipment use, supply quantities, hold cutoff and any replanning delta. Keep paid minutes distinct from reserved time. Reject an infeasible plan regardless of price.
