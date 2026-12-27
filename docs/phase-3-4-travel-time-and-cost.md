# Phase 3.4 — Travel time and cost calculation

**Design for review.** No rates, subsidies or booking permissions are enabled. Pune and INR are examples. Each operating region needs an approved rate card and evidence from local trips before launch.

## Decide whether the trip fits

Use the [serviceability decision](phase-3-3-location-serviceability.md) for each dated occurrence. Reject unsupported areas, modes and expired or incomplete itineraries. Never turn a missing route into zero minutes or a free trip.

1. Start at the later of previous release (including cleanup and required rest), shift start and current time plus remaining confirmation and preparation lead time. Include shopping before departure only if performed there.
2. For each leg request a directional route for the projected departure, including traffic or timetable waits. Add access, parking, transfers, uncertainty allowance and stop work once each. Record which components the provider already includes. Use a locally calibrated upper travel estimate or add a calibrated reserve to a typical estimate. Avoid adding the same uncertainty twice.
3. Offer the first arrival slot at or after that instant, rounded up on the regional slot grid. Include waiting until the slot. For a promised meal-ready time, work backwards through setup and cooking to find required arrival. Recalculate time-dependent routes at the proposed departure. The latest feasible first departure less preparation and confirmation time gives the booking cutoff.
4. Reserve arrival through setup, service, cleanup and handover. Recheck the next appointment and safe return against shift, rest, distance and time limits. Check each person and vehicle independently across all linked accounts. Reject if any constraint fails. Price cannot override feasibility.
5. Use UTC instants for elapsed time and the service timezone for local schedules. Resolve ambiguous clock changes explicitly. Recheck each recurring date including holidays. Atomically hold affected calendars and itinerary versions before accepting. A stale version requires recalculation.

**Example.** A chef finishes at 11:45. A 40-minute drive plus 15 minutes for access and uncertainty puts earliest arrival at 12:40. Reject 12:30. Offer 12:45 on a 15-minute grid only if the onward schedule fits. With unchanged traffic, a 12:45 arrival allows departure by 11:50. With 20 minutes of advance preparation and confirmation, the request cutoff is 11:30, provided those tasks can run independently of the previous job. If the chef needs those 20 minutes personally after 11:45, earliest arrival moves to 13:00.

## Price the itinerary

Version by region, currency, minor-unit precision, service, mode and effective dates. Store metres, seconds and integer minor units. Compute each leg using exact ratios and round half up once to a minor unit. Apply an approved minimum once per outing, allocating any top-up explicitly. A ceiling triggers review if it would underpay the professional.

**Leg pay** = distance cost + paid travel time + approved incidentals.

- For a car or two-wheeler, use road metres × mode rate per km / 1000. Calibrate with local fuel or charging, efficiency, maintenance and wear. Fuel is already included. For public transport use approved fares and transfers. For hired transport use an approved fare inclusive of its stated extras. Walking has zero vehicle cost. All modes require safe access and realistic equipment capacity.
- Multiply compensated seconds by the hourly travel rate / 3600. Include scheduled road time, access, required waiting and transfers. An unused contingency reserve blocks capacity only. Record actual excess time separately for review. Peak traffic can increase predicted minutes. Apply a separate premium only under a disclosed local rule with a named funder.
- Add unavoidable tolls and parking once against the affected stop or leg. Pre-authorize estimates and caps. Reconcile receipts downwards, obtain consent before optional increases and escalate unavoidable overruns to dispatch. Never require an unsafe route to meet a cap.
- Customer-supplied groceries at home add no shopping trip. For chef procurement route through the approved shop, price the actual detour once, pay shopping labour separately and reimburse approved groceries against receipts up to the agreed cap. Require consent for substitutions. For customer ingredients sent to a kitchen, verify separate pickup, custody and intake before quoting.
- For prepared meals, reserve kitchen readiness, courier pickup, safe transit and handover independently. Use the courier contract for delivery including any return terms. Charge chef travel only for a distinct required trip. Check food safety deadlines at every stop. A failed handover goes to dispatch under the agreed return or disposal policy.

## Allocate each leg once

Keep one versioned row per physical leg, person and occurrence with private endpoints, departure, route basis, mode, paid seconds, reserved seconds, costs, payer shares, payee and status. Deduplicate retries by itinerary version and leg ID. Reverse superseded allocations with linked entries. Never settle both versions.

For a standalone visit the customer funds the approved outward and agreed return legs. Personal detours are excluded. For consecutive visits, the first household funds the initial leg and the last funds the return. Split the connecting leg equally between adjacent households. Allocate odd minor units to the earlier booking. For courier batches allocate shared segments equally among orders served by that segment, assigning remainder units in booking order. Keep order-specific expenses separate.

Cap each customer's share at the accepted ceiling and standalone equivalent. Credit savings to that customer. Protect accepted travel guarantees with a separately approved platform contribution for any shortfall. Require a funded reserve before accepting a change. Without it, retain the existing plan or escalate to dispatch. Never transfer a cancellation penalty to an unaffected customer.

| Example in INR | A | B | Platform contribution | Chef receives |
| --- | ---: | ---: | ---: | ---: |
| A alone, base → A 40 and A → base 40 | 80 | — | 0 | 80 |
| Add B before departure, base → A 40, A → B 30, B → base 50 | 55 | 65 | 0 | 120 |
| B cancels before departure, A now capped at 55, actual round trip 80, accepted guarantee 120 | 55 | 0 | 65 | 120 |

The last row assumes a full refund to B and a guaranteed total of 120. The platform funds 25 for the restored return and 40 for the guarantee. Any permitted cancellation recovery offsets that contribution once. After departure preserve completed legs and approved expenses, reroute remaining legs and record responsibility for the disruption. Verify funding before promising guarantees.

## Check viability before showing a quote

Illustrative rates of ₹5/km and ₹60/hour give ₹40 for 4 km and 20 paid minutes. Two identical legs cost ₹80. A 60-minute trip each way over 20 km each way costs ₹320 before extras. Reject it if either leg exceeds local limits, even if both addresses are in the same city.

Follow the [business model](phase-3-1-business-model.md). With ₹600 labour, ₹80 travel, a 5% customer fee and 10% chef commission on labour, the customer pays ₹710, the chef receives ₹620 before expenses and the platform earns ₹90 gross. Exclude travel, receipts and tips from both fee bases. Reconcile direct collections before transfers. Taxes require local review.

For each occurrence require both checks after rounding actual fees.

- Chef payout less unreimbursed operating costs and actual travel expense must cover the regional earnings target for all committed hours including waiting and return. Offset reimbursed expenses exactly once. With two hours cooking, 40 minutes travel, ₹40 vehicle expense, ₹180/hour target and ₹80 travel pay, required net is ₹480. Minimum whole-rupee labour is ceiling((480 + 40 − 80) / 0.90) = ₹489.
- Platform fees less processing, support, refunds provision and subsidies must cover the contribution target. With ₹75 fixed costs, zero target and combined 15% fees, minimum labour is ₹500. The binding minimum here is ₹500. Recalculate with actual variable costs, taxes and guarantees. A ₹65 guarantee subsidy would turn ₹90 − ₹75 into a ₹50 loss. Reserve or decline that risk before accepting B.

## Quote, consent and verification

Show customers the arrival window, travel breakdown, fees, total, ceiling, expiry and cancellation terms. Show professionals paid time, reserved time, stops, return assumptions, expenses, guaranteed payout and estimated net hourly earnings. Hide private addresses of other customers. Preserve quote ID, consent, route and policy versions, expiry, itinerary version and funding allocations for disputes under regional retention rules.

Recheck at checkout, acceptance, schedule or address changes and dispatch. Expired quotes, higher charges, reduced pay or material timing changes require renewed consent from affected parties before committing. Keep existing commitments protected during outages. Offer rescheduling, reassignment with consent or cancellation support if travel becomes unsafe.

Before launch replay the worked examples plus asymmetric return traffic, missing fare, duplicate toll, odd-unit split, simultaneous holds, daylight-saving changes, cancelled recurring dates, stale routes, failed delivery and duplicate settlement. Require zero overlapping reservations and exact equality between funded amounts and payouts for every leg plus adjustments. Track predicted versus actual minutes by area and mode, late arrivals, expense variance, chef net hourly earnings and contribution after subsidies. Pause affected routes when approved local limits are breached.

Continue with [identity verification in Phase 3.5](phase-3-5-chef-identity.md) and keep the [launch gates](marketplace-readiness.md) open until implementation and field evidence are available.
