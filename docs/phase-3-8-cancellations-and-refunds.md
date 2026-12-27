# Phase 3.8 — Cancellations, replacements, disputes and refunds

**Proposed operating policy.** Phase 5 implements service changes with simulated money, Phase 6 implements financial reconciliation and Phase 8 supplies support tooling. Apply the [service agreement](phase-3-1-business-model.md) and [operational handoffs](phase-3-2-operational-journeys.md). No penalty, automatic debit or live refund is enabled here.

## What the customer and chef agree to

Before acceptance display the dated occurrence, local time and timezone, free cancellation cutoff, procurement permission, itemized maximum exposure, late arrival and no-show rules, replacement choices, refund channel and support route. Snapshot the accepted policy version. Show a cancellation preview with earned amounts, estimated refund, pending evidence and affected dates before confirmation. Provide immediate safety reporting without requiring a financial decision.

Regional operations and legal reviewers must approve cutoffs, caps, grace periods, contact attempts, evidence rules, deadlines, consumer rights and who funds losses. Respect stronger statutory rights. Use server receipt time for requests, including those logged by support during outages. At the exact free cutoff apply the free rule. No retrospective charges. Block new offers with missing terms and preserve help for existing orders.

## Decision table

| Trigger | Service action | Proposed financial outcome |
| --- | --- | --- |
| Pending request withdrawn, rejected or expired | Release all holds once and notify both parties | No charge. Void authorizations or return any captured money |
| Customer cancels through the free cutoff | Cancel the selected occurrence. Schedule procurement after this cutoff unless the platform accepts the risk | Full reversal. Platform covers any approved early commitment |
| Customer cancels later, before costs arise | Release calendar and stock | Full reversal under the proposed actual-cost policy. No flat penalty |
| Customer cancels after authorized purchases, preparation or departure | Stop avoidable work. Record receipts, salvage, progress and actual travel | Retain only allowed documented net costs within accepted caps. Return the balance |
| Customer unavailable or entry refused | Dispatch verifies the correct entrance and timing, logs masked contact attempts and supervises the agreed wait if safe. Allow departure when it ends | Review attribution first. Wrong address supplied by the platform or an unapproved visitor cannot trigger a customer no-show fee |
| Chef cancels, misses the arrival window or cannot finish | Notify the customer immediately. Offer a feasible new time, replacement or cancellation | No charge for unperformed work. Reverse related fees. Platform funds approved recovery pending any separate liability decision |
| Unsafe conditions, illness, severe weather or system outage | Stop unsafe work, secure the people involved and escalate. Never require waiting in danger | No automatic fault penalty. Reverse unfulfilled service and assign unavoidable approved costs to the regional contingency budget pending review |
| Incomplete or disputed work | Record delivered items and disputed lines. Preserve the service history | Pay undisputed amounts. Review partial remedies and related fees. A completion code alone cannot settle a complaint |
| Delivery fails, seal breaks or safe handover deadline lapses | Record custody and isolate affected food. Offer a fresh safe replacement or refund. Follow local disposal rules | Reverse failed items and attributable delivery fees for provider failure. Review unreachable recipients separately. Never reallocate unsafe food |

For recurring work default to one occurrence. Show an explicit list and total for cancelling future dates. Preserve past receipts and other households' reservations. A shared kitchen batch releases only unused allocations. Recompute travel and honor other customers' agreed ceilings and chef guarantees under [Phase 3.4](phase-3-4-travel-time-and-cost.md).

## Replacement and rescheduling

1. Dispatch records the reason, original assignment, decision deadline and whether the original plan is still viable. Immediately revoke an unavailable or unsafe visitor's directions. Keep a viable original booking during a voluntary change.
2. Check the replacement's [verified identity](phase-3-5-chef-identity.md), skills, dietary requirements, equipment, travel, rest, team roles and [calendar](phase-3-6-capacity-and-scheduling.md). Hold feasible resources briefly. Share only coarse location until assignment.
3. Show the proposed professional, arrival window, changed scope and total. Require the replacement's acceptance and explicit customer consent. Silence or expiry never authorizes substitution. Platform-funded recovery needs budget approval. Changes requested by the customer require an accepted revised quote.
4. Atomically compare occurrence and assignment versions, swap reservations, transfer custody where permitted, revoke old access and record notification events. Release failed candidate holds. An unavailable original cannot be reinstated. If no safe option remains, cancel unfulfilled work and open the financial adjustment.
5. On an unapproved doorstep substitution, advise refusal of entry and immediate support contact. Never require the customer to verify private documents.

## Dispute handling

Support issues a case ID accessible even after account suspension. Link the occurrence, reason, affected amounts, responsible owner, backup, next update, response deadline and appeal route. Distinguish safety, quality, conduct, non-delivery, incorrect amounts and missing repayments.

- For immediate danger prioritize leaving safely and contacting local emergency services. Escalate to the safety lead immediately. Trace affected batches and pause related dispatch when necessary. Keep the financial review separate.
- Invite both parties to respond privately. Use booking events, masked contact records, relevant receipts and provider references. Limit access and retention. Never demand private home footage, banking credentials or contact with an alleged aggressor.
- Support proposes the remedy with reasons and evidence. Finance checks authority, tax adjustments, recipient balances and prior reversals. Require independent approval for exceptions. A different reviewer decides appeals and records any correction as a linked entry.
- Notify each party of their own outcome, amount, expected timing and appeal deadline. Escalate missed deadlines to the shift lead and hand over open cases with named owners. Preserve independent complaint channels. Repeated disputed claims trigger review without automatic penalties.

## Refund and reconciliation rules

Keep separate service, dispute and money records. A cancelled visit can have a pending refund. A completed visit can have an open dispute. A closed support conversation cannot mark money returned.

1. Start with original rounded lines from [Phase 3.7](phase-3-7-pricing-and-unit-economics.md). Retain accepted delivered work and only pre-disclosed eligible net costs. Deduct returns, salvage and prior compensation. Apply category caps and the aggregate cap. Never charge the same groceries, labour or travel twice. Reverse customer fees and commission on reversed service. Allocate discounts and taxes using original funding and approved local rules.
2. Calculate remaining refund per original payment in integer minor units. Subtract final customer liability, settled refunds and credits already returned through chargebacks from verified collections. Floor at zero. Reserve pending reversals before new instructions and reconcile overlapping bank disputes first. Record excess compensation separately with an approved funder. Never automatically debit a shortfall.
3. Release uncaptured authorizations. For money under platform control, return funds to the original method where possible. For direct cash or UPI, assign the actual collector a repayment amount and due date. Verify repayment independently where possible. A screenshot or unilateral claim alone leaves the amount unresolved. Escalate missed repayments and track any approved customer advance against the same claim.
4. Persist the decision and outgoing instruction together. Use a unique adjustment reference per payment and decision line. Reuse it on retry, authenticate callbacks and deduplicate events. Track approved, submitted, uncertain, failed and reconciled amounts. Check provider status before retrying ambiguous transfers. Record post-payout recovery separately without unauthorized deductions or delaying legally due refunds.
5. Finance reconciles daily against provider, bank and verified direct-payment evidence. Show outstanding amounts, expected initiation and bank arrival separately. Keep failed payments assigned until verified resolution. Issue corrected receipts and preserve the audit trail.

### Worked examples in INR

Assume no taxes or discounts. Caps and amounts illustrate the rules only.

| Case | Calculation | Outcome |
| --- | --- | --- |
| ₹710 visit cancelled free after direct collection | Chef collected ₹680 and platform ₹30 | Chef owes ₹680 and platform owes ₹30. Cancel the ₹60 commission receivable. If only ₹30 returns, ₹680 remains open |
| ₹1,010 prepaid visit cancelled after shopping | ₹260 authorized groceries less ₹60 returned, plus ₹40 eligible travel. Aggregate cap ₹220 | Retain ₹220 and refund ₹790. Platform covers the ₹20 excess if guaranteed to the chef |
| One free cancellation in four prepaid visits | ₹4,040 less ₹1,010 | Three visits remain worth ₹3,030. Gross platform fees fall from ₹360 to ₹270 |
| Partial service accepted after travel | Original ₹710. Retain ₹300 labour, ₹15 customer fee and ₹80 travel | Refund ₹315. Chef entitlement becomes ₹350 after ₹30 commission. Gross fees become ₹45 |
| Retry after partial refund | ₹315 approved, ₹100 settled and ₹215 pending | New instruction ₹0. Reconcile the pending ₹215 first |

## Required release drills

| Scenario | Pass condition |
| --- | --- |
| Acceptance races cancellation at the free cutoff | One serialized outcome with the recorded cutoff honored, no orphan hold or duplicate adjustment |
| Replacement expires or customer declines | Candidate access and capacity released. Only a viable original remains active |
| Chef cancels after departure or a team member becomes unavailable | No unapproved visitor, no charge for unperformed work and adjacent bookings rechecked |
| One recurring date disputed or a batch delivery fails | Other receipts unchanged. Trace and isolate all affected food where required |
| Refund after payout, delayed callback, chargeback and restart | No duplicate customer credit. Recovery from the payee remains visible |
| Missing cash receipt, disputed no-show or staff handover | No automatic collection or closure. Named owner, next update and independent appeal retained |

Track cancellations by initiator and stage, replacement acceptance, late refunds, outstanding direct recoveries, appeals and compensation cost by region. Keep [B4 and B11](marketplace-readiness.md) open until staffed drills and settlement reconciliation pass. [Phase 3.9](phase-3-9-safety-compliance-and-insurance.md) must validate regional rights, safety escalation, insurance and evidence retention before rollout.
