# Phase 3.5 — Chef identity and duplicate account prevention

**Design for review.** [Launch gate A2](marketplace-readiness.md) stays open. No live verification, identity collection or account changes are enabled by this document.

## What counts as one chef?

One person has one professional record across regions, one calendar and one set of personal restrictions. They may work for several kitchens. Each kitchen can employ several independently verified people. Two siblings sharing a phone, address or kitchen can both work if their individual calendars and shared equipment allow it.

At revision 5e74b2c, [UserSchema](../backend/models/Comman/UserSchema.js) requires unique email and stores verification. [Booking](../backend/services/booking.js) checks active, available and verified status and queries slots by chef account. A second approved account with another email could represent the same person. Retain account checks and add these server-owned records.

| Record | Rule |
| --- | --- |
| Professional | Stable internal person ID, identity state, restrictions, eligibility version and calendar version. Each account has at most one active chef link. Only one primary login after consolidation |
| Identity evidence | Unique issuer, subject namespace and opaque stable subject reference mapped to one person. Keep assurance level, scope, expiry and evidence version. A verification session ID cannot identify a repeat applicant |
| Assignment | Person, kitchen or team, role, service, region and validity dates. Verify local permission separately for each assignment |
| Reservation | Person ID, booking and occurrence IDs, role, occupied UTC interval, status, hold expiry and itinerary version. Preserve original account ID for receipts |
| Review case | Reason, restricted evidence references, decision, reviewer, timestamps, appeal, next action and retention deadline |

## Onboarding and matching

1. Verify control of the contact channel, explain processing and offer accessible recovery. Allow drafts while pending. Use a locally approved verification provider or documented equivalent manual review. Configure permitted evidence, age and work eligibility, renewal, retention and appeal deadlines by jurisdiction. Block activation where no approved process exists.
2. Bind each verification attempt to its authenticated applicant. Validate provider authenticity, attempt binding, freshness and final outcome server-side. Deduplicate events and ignore older decisions. A browser success screen or admin verification toggle alone cannot grant eligibility.
3. Resolve the stable subject under a unique database constraint in the same transaction as linking. If concurrent claims collide, reload the existing claim and route the second applicant to review. Never grant access to existing records from a match alone.
4. Check service credentials and payout ownership separately. Require fresh authentication, independent confirmation, notice to the previous verified channel and a reviewed payout hold for beneficiary changes. A shared business bank account requires documented authority.
5. Activate only when identity, account, local assignment and required credentials are current for the service window. Recheck at discovery, quote, hold, acceptance and dispatch, including each recurring occurrence. Provider outages leave new or expired checks pending. Existing valid evidence follows its approved freshness window.

| Evidence | Decision |
| --- | --- |
| Same stable subject on a new account | Pause new activation, offer secure recovery and investigate impersonation. Keep the existing account protected |
| Different providers, renewed documents or changed name | Check continuity using approved evidence. Escalate unresolved matches to a trained reviewer. Provider references alone cannot deduplicate across namespaces |
| Same device, network, name, address, contact or payout destination | May inform proportionate review. Never automatically merge, suspend or disclose another account on these signals |
| Confirmed evasion of a personal restriction | Apply the restriction across all linked chef access and open a reviewable case. Preserve unrelated household members' access |

Use a neutral applicant message such as “We need to verify your details before you can take bookings.” Provide a case reference, next step and local review deadline without exposing another account.

## Booking and substitution

Resolve the person from the approved assignment on the server. Reject missing, ambiguous or restricted links. Use the [travel itinerary](phase-3-4-travel-time-and-cost.md) to include procurement, access, work, cleanup, rest and onward travel. A kitchen batch can group compatible orders into one approved work block. Two household visits cannot occupy the same person simultaneously.

- Within a transaction, conditionally advance each affected person's calendar version in stable ID order, checking the eligibility version too. Read current holds and commitments, recompute adjacent travel, check shared resources and write all changes together. Retry conflicts from fresh state. A read-only overlap check permits concurrent inserts.
- Use half-open intervals. An overlap exists when existing start is before proposed end and proposed start is before existing end. Treat expired holds as released by server time even before cleanup. Convert a live hold once with an idempotency key. Reject stale acceptance after suspension, relinking or expiry.
- Resolve every team member separately. Duplicate people cannot fill two places in a crew. A replacement requires independent clearance, a fresh calendar check, updated quote and customer approval. Transfer the reservation atomically and revoke old directions. If consent fails, offer support or cancellation.
- At arrival let the customer confirm the assigned professional through the app. If a different visitor appears, advise the customer to decline entry and contact support. Pause handover, restrict directions and start the safety process. Never ask the customer to photograph identity papers.

## Recovery, review and privacy

Distinguish a compromised login from a person-wide restriction. Revoke affected sessions, sockets and access to addresses immediately. For a personal suspension also remove all linked listings from discovery, stop new holds and send upcoming and active work to dispatch. Protect an in-progress visit with a human safety check. Account recovery and earned payment disputes remain accessible through support.

Require independent proof before restoring access. For confirmed duplicates, freeze both calendars during reconciliation, review overlapping commitments with dispatch, designate a primary login and retire redundant chef access. Preserve order ownership history, settlements, reviews and restrictions. Reconcile payout ledgers before release. Keep an audited reversible mapping. Never silently combine private messages or customer profiles.

Give the applicant a reason category and appeal route. A different reviewer decides appeals. Require a second approver for consolidation, separation and manual overrides. Log every decision and escalate overdue cases. On reversal, rebuild calendar links, check conflicts and restore only valid permissions. Never revive old sessions.

Prefer provider-hosted evidence capture. Keep raw documents, biometric material and government numbers out of ordinary application storage, logs, analytics, chat and exports. Restrict evidence access by role, encrypt references, audit access and delete on the approved schedule including provider copies. Document legal holds and any permitted minimal fraud records. Cross-region matching requires lawful data sharing. Escalate gaps in coverage before activation.

## Release evidence

Run in shadow mode with synthetic or consented records first. Review legacy verified accounts individually, backfill person links and future reservations, reconcile counts and leave ambiguous cases with support. Roll out by region. If matching fails, pause affected new reservations and preserve existing commitments for dispatch review.

| Required automated or operational drill | Pass condition |
| --- | --- |
| Two emails claim one subject concurrently, then replay callbacks | One professional, no second activation or access to the first login |
| Two verified relatives share a device and kitchen | Separate identities and calendars, shared equipment limits enforced |
| Two linked accounts request overlapping home visits across zones | Exactly one hold succeeds, including travel conflicts |
| Duplicate team member or unapproved substitute | Assignment blocked and no new directions disclosed |
| Restriction imposed between hold and acceptance | Stale acceptance fails across all linked accounts and dispatch sees affected work |
| Lost phone, payout change and false match appeal | Independent recovery, protected funds and audited correction without data leakage |
| Expired evidence on one recurring date or provider outage | Affected date held for review, other valid commitments preserved |
| Legacy consolidation and reversal | No lost bookings, duplicate payouts, revived sessions or mixed messages |

Trust owns duplicate decisions and appeals. Dispatch owns affected visits. Finance reconciles payouts. Privacy reviews evidence handling. Track confirmed duplicates, overturned decisions, case age, unauthorized substitutions and calendar conflicts by region. Require zero double reservations and zero unauthorized account disclosures in release drills.

**Phase 3.6** will define effort, equipment, capacity, rest, hold duration and schedule changes using this person-level calendar.
