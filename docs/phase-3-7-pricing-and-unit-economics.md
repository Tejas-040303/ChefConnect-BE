# Phase 3.7 — Pricing, commission and unit economics

**Design for Phase 6 implementation.** The customer and chef share platform fees. All percentages, costs and payout windows below are illustrative. Approve each region, currency, service and collection method separately. No live charges or deductions are authorized.

## Build a quote

Use the [service agreement](phase-3-1-business-model.md), [travel allocation](phase-3-4-travel-time-and-cost.md) and [feasible work plan](phase-3-6-capacity-and-scheduling.md). Reject infeasible work before pricing. Replace the legacy guest-hour surcharge when labour is already priced into the new quote. Preserve historical receipts.

1. For home cooking, price planned labour by role and paid minutes at the agreed hourly rates. Include approved shopping labour once. For prepared meals use portions × menu price including ingredients, kitchen overhead and labour. For teams record each member's share and verify each person's earnings. Apply any service minimum transparently before fees.
2. Use this service base B for the customer fee F and chef commission C. Example rates are 5% and 10% respectively. Exclude separately reimbursed groceries, travel, parking, tolls, courier charges, taxes and tips from both fee bases. Ingredients embedded in a meal stay in its menu price.
3. Customer groceries add zero reimbursement. For chef purchases show the approved cap and estimated amount separately. Settle only supported receipts, release unused allowance and require consent before overspending. A ₹300 estimate settled at ₹260 reduces the total and chef reimbursement by ₹40 with unchanged fees.
4. Store integer minor units, currency precision and rates in basis points. Round each fee half up once per occurrence. Allocate any remainder by largest fractional share with stable recipient ID as tie breaker. Sum rounded visits for a series. Never combine currencies.
5. Show service scope, fees, expenses, taxes, discounts, customer total, chef deductions and payout, and each recipient's timing. Store quote ID, versions of policy, menu, route and plan, expiry, consent and balance by recipient. Check these server-side at hold and acceptance. A changed plan, expired quote or tampered total requires a fresh offer. Preserve accepted prices unless affected parties agree to revisions.

## Follow the money

Before taxes, tips and discounts, let R be chef reimbursements including travel and D independent delivery. Customer total = B + F + R + D. Chef entitlement = B − C + R. Courier entitlement = D. Gross platform fees = F + C. Each row must balance.

| Example in ₹ | Base | R | D | F | C | Customer pays | Chef receives | Courier | Gross fees |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Home visit, customer supplies groceries | 600 | 80 | 0 | 30 | 60 | 710 | 620 | 0 | 90 |
| Chef shops within agreed labour | 600 | 380 | 0 | 30 | 60 | 1,010 | 920 | 0 | 90 |
| Four identical shopping visits | 2,400 | 1,520 | 0 | 120 | 240 | 4,040 | 3,680 | 0 | 360 |
| Prepared meal, independent courier | 400 | 0 | 60 | 20 | 40 | 480 | 360 | 60 | 60 |

Record tips for the intended recipient. A platform-funded coupon reduces customer collection and platform contribution while preserving chef pay. A chef-funded discount requires prior agreement and recalculation of the fee base and earnings floor. Identify tax owner, taxable lines, inclusive or exclusive display, withholding and invoice issuer with local advisers before activation. Separate tax liabilities from earned fees.

## Decide whether an order works

**Chef earnings.** Subtract actual out-of-pocket expenses from payout including reimbursements. Divide by total committed hours including travel, waiting, setup and cleanup. Count each minute and expense once. Allocate shared batch costs across saleable portions and stress-test unsold portions. Check individual team members independently.

For three committed hours at a target ₹180/hour with ₹80 travel pay and ₹80 travel cost, the chef needs ₹540 after costs. At 10% commission the minimum service base is (540 + 80 − 80) / 0.90 = ₹600. The ₹620 payout leaves ₹540. A fourth unpaid hour cuts earnings to ₹135/hour. Replan or reprice before acceptance.

**Platform contribution.** Subtract processing, variable support, expected refund losses, fraud, incentives, guarantees and other variable expenses from gross fees. Deduct each cost once. Replace estimates with actual losses when reconciling. Exclude reimbursed pass-through funds from revenue even if the gateway charges on the entire collection.

| Home visit scenario | Gross fees | Processing | Support | Loss allowance | Extra subsidy | Contribution |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 2% processing on ₹710 | 90 | 14.20 | 30 | 10 | 0 | 35.80 |
| Same visit with ₹65 travel guarantee | 90 | 14.20 | 30 | 10 | 65 | −29.20 |
| ₹300 extra grocery reimbursement, 2% on ₹1,010 | 90 | 20.20 | 30 | 10 | 0 | 29.80 |

For the first row, contribution before rounding is 0.15B − 0.02(1.05B + 80) − 40. A ₹30 target requires a whole-rupee base of at least ₹556. The chef floor raises the binding minimum to ₹600. Recheck rounded fees, local minimums and actual processing terms. If the customer budget falls below the viable quote, offer another time, smaller scope or eligible nearby chef. A deliberate loss requires an approved subsidy budget.

**Monthly break-even.** Divide fixed operating costs by weighted average contribution per fulfilled order and round up. At ₹35,800 fixed costs and ₹35.80 contribution, 1,000 identical visits cover those costs. A nonpositive average has no volume-based break-even. Compare required volume with local demand and available chef hours before expansion. Track each region and service separately, including acquisition spend, repeat orders, cancellations, unpaid commissions and payout delays.

## Collection, release and correction

- **Direct collection today.** If the chef receives ₹680 and the platform receives ₹30, record ₹60 commission receivable. Keep it outstanding until independently reconciled. Require an approved invoicing cycle, credit limit and overdue escalation before enabling direct collection. A cash acknowledgement alone cannot demonstrate settlement.
- **Provider split proposal.** For a ₹710 payment, allocate ₹620 to the chef and ₹90 to the platform before processing costs. Never invoice that commission again. Verify provider events, deduplicate by event ID and reconcile against settlement records. Avoid holding customer funds outside an approved arrangement.
- **Proposed payout timing.** For provider-managed payments target initiation within two local business days after verified completion and cleared funds, measured from the later event. Disclose expected bank arrival separately. Release undisputed balances, isolate contested amounts and escalate missed deadlines. Track pending, initiated, settled, failed and reversed transfers separately. Reconcile uncertain transfers before retrying.
- **Adjustments.** Keep linked, immutable entries for corrections, payer, payee and funding source. Reverse original rounded allocations. If one of four visits is cancelled without penalty before procurement, three visits total ₹3,030 and gross fees ₹270. Release an unpaid authorization or refund a captured balance exactly once. [Phase 3.8](phase-3-8-cancellations-and-refunds.md) determines responsibility for incurred costs and disputes.

## Phase 6 acceptance evidence

Replay every example in minor units. Verify the recipient sum equals funding including subsidies, tax and tips. Test half-unit rounding, mixed currencies, expired quotes, duplicate callbacks, grocery underruns, a failed payout retry, cancellation after partial settlement and a commission already collected by split. Confirm customer receipts, chef statements and finance balances agree. Keep [finance launch checks](marketplace-readiness.md) open until provider reconciliation, local tax review and regional cost evidence are complete.
