# ChefConnect roadmap

Continue in the existing repository. Phase 1 landed in `main` through PR #5. Work through one module at a time and extend regression coverage with each change.

## Recovery and stabilization

| Step | Scope | Status |
| --- | --- | --- |
| 0 | Restore the development environment, Atlas, Cloudinary and local builds | Complete for development |
| 1.1 | Admin authentication and authorization | Complete |
| 1.2 | Customer and chef authentication, sessions and role boundaries | Complete |
| 1.3 | Profiles, image management, menus and schedules | Complete |
| 1.4 | Prices, capacity, cancellations, expiry and order transitions | Complete |
| 1.5 | Direct payment claims, chef decisions, retries and receipts | Complete for manual verification |
| 1.6 | One review per completed, paid booking, ownership, ratings and dashboard consistency | Complete · 66 of 66 checks passed on Windows at `6c67335` |

Run `node e2e/check.mjs` from the repository root and share `e2e/reports/latest.txt`. A passing report covers the automated cases with temporary MongoDB and simulated external services. It cannot certify live delivery, uploads or bank settlement.

## Stabilization and next phases

| Step | Work | Completion check |
| --- | --- | --- |
| 1.7 | Chat and order notifications | Complete · 76 of 76 checks passed on Windows at `3e6a4d6`. |
| 1.8 | Admin operations, complaints, enquiries, training and expenses | Complete · 83 of 83 checks passed on Windows at `52d2cc0`. Covers account suspension, order filters, support delivery, training transitions, approved expenses and dashboard counts. |
| 1.9 | Dependencies, configuration and security review | Complete · 83 of 83 checks passed on Windows at `52d2cc0`. See [audit scope and remaining risks](SECURITY-REVIEW.md). |
| 2 | Full frontend redesign | Implemented. See [design and regression coverage](docs/phase-2-design.md). Check the production build and full journey with `node e2e/check.mjs` before merging. |
| 3 | Operating model and serviceability | Agree service scope, identity, time, pricing, safety, privacy and exceptions. Model calendars and quote versions before ranking. |
| 4 | Discovery and recommendations | Filter for safe, reachable, available supply first. Validate ranking, fallback and fair exposure. |
| 5 | Booking and field operations | Reserve real people atomically. Verify arrival, completion, disruption and recovery. |
| 6 | Money and sustainability | Price travel and labour. Reconcile payments, refunds, commissions, tax and chef earnings. |
| 7 | Trust, safety and privacy | Verify identities, manage incidents and prove data access and deletion controls. Start critical safeguards in Phase 3. |
| 8 | Administration and support | Staff escalation, audit sensitive actions and rehearse replacements and disputes. |
| 9 | Live integrations and infrastructure | Exercise provider outages, credentials, backups, monitoring and rollback in staging. |
| 10 | Release testing | Run the full suite and operational drills with evidence against every pilot blocker. |
| 11 | Controlled regional pilot (Pune first) | Open one bounded service area with staffed hours and booking caps. Measure outcomes by zone and shift. |
| 12 | Expansion and operations | Require sign-off per area and service. Re-check economics, safety and capacity before each expansion. |

## Marketplace readiness

**Pilot on hold.** Design for all regions. Pune is the initial pilot example, and each market requires separate approval. The [operational risk register and launch checks](docs/marketplace-readiness.md) define the work behind phases 3–12. Phase numbers organize delivery. Safety, privacy and financial requirements apply throughout.

### Phase 3 sequence

1. **3.1** [Business model and operating boundaries](docs/phase-3-1-business-model.md) — service scope decided. Single and recurring home cooking plus prepared-meal delivery, customer choice of grocery supplier and two-sided fees. Rates and operational approvals remain open.
2. **3.2** [Operational journeys](docs/phase-3-2-operational-journeys.md) — seven roles, three services, handoffs, exceptions and acceptance drills mapped. Implementation and live drills pending.
3. **3.3** [Location and serviceability](docs/phase-3-3-location-serviceability.md) — multi-region design documented. Provider trials, pricing and implementation pending.
4. **[3.4](docs/phase-3-4-travel-time-and-cost.md)** Review travel time, minimum lead time, shared costs and payout guarantees.
5. **[3.5A — Core identity](docs/phase-3-5-chef-identity.md#35a-core-identity)** Establish one professional ID and calendar per person before implementing person-level scheduling.
   - **[3.5B — Advanced verification](docs/phase-3-5-chef-identity.md#35b-advanced-verification)** Defer provider integration until production preparation. Prove required regional controls before pilot approval.
6. **[3.6](docs/phase-3-6-capacity-and-scheduling.md)** Capacity, rest, holds and schedule changes documented. Implementation requires the 3.5A identity contract.
7. **[3.7](docs/phase-3-7-pricing-and-unit-economics.md)** Pricing, earnings floors and settlement design documented. Regional rates and collection approval pending.
8. **[3.8](docs/phase-3-8-cancellations-and-refunds.md)** Cancellation, replacement, dispute and refund responsibilities documented. Regional terms, staffing and payment authority pending.
9. **[3.9](docs/phase-3-9-safety-compliance-and-insurance.md)** Safety procedures, legal review and insurance evidence defined. Regional approvals and drills outstanding.
10. **[3.10](docs/phase-3-10-architecture-and-migration.md)** Architecture and migration plan ready for Phase 4 development. Synthetic rehearsal passed. Migration, ranking and pilot approvals remain open.

### When Phase 3 designs become working features

Phase 3 defines contracts, starts critical privacy and safety safeguards and closes with 3.10 migration, rollback and feasibility checks. A documented design does not pass a launch gate.

| Phase | Implementation sequence |
| --- | --- |
| 4 | Build the 3.1–3.2 service and role model and 3.5A identity links first. Implement 3.3 location, 3.4 routes and 3.6 schedule feasibility for discovery before ranking. Results remain provisional |
| 5 | Reuse those checks for transactional holds, calendars, recurring bookings and field operations. Implement the operational side of 3.8 changes with simulated quotes |
| 6 | Implement the 3.4 travel pay and 3.7 pricing engine, checkout, ledger, payouts and 3.8 refund rules. Replace simulated quotes before any paid rollout |
| 7–9 | Complete 3.5B assurance and 3.9 controls, staff support and validate integrations in staging. Apply privacy requirements before collecting real data |
| 10–11 | Prove release gates in testing, then open only an approved regional pilot |

## Phase 4 implementation

- [4.1 Marketplace catalog](docs/phase-4-1-service-catalog.md) implemented as a customer-only backend preview. Disabled by default. No booking authorization.
- [4.2 Professional identity](docs/phase-4-2-professional-identity.md) adds manual identity review and eligibility enforcement behind a separate switch. Provider verification, account consolidation and migration sign-off remain open.
- [4.3 Private locations](docs/phase-4-3-private-locations.md) supports manual coordinates, one-time GPS and optional Photon search. Disabled by default.
- [4.4 Service areas and travel feasibility](docs/phase-4-4-travel.md) adds optional two-way driving checks. No booking authorization.
- [4.5 Chef capacity and availability](docs/phase-4-5-capacity.md) adds opt-in checks for single-chef visits. Disabled by default.
- [4.6 Provisional home visit search](docs/phase-4-6-discovery.md) checks identity, travel and capacity before displaying matches. Disabled by default.
- [4.7 Home visit ranking](docs/phase-4-7-visit-ranking.md) orders each eligible group by saved cuisines and recent reviews with daily tie rotation. Disabled by default.
- [4.8 Exposure balancing](docs/phase-4-8-exposure.md) rotates home visit groups and near ties with a repeatable synthetic comparison. Disabled by default.
- [4.9 Discovery performance and resilience](docs/phase-4-9-discovery-performance.md) batches provisional checks, limits concurrent work and measures local search latency.
- [4.10 Branch review](docs/phase-4-10-review.md) covers directory recommendations, error handling and remaining release checks. Merged through PR #7.

## Phase 5 — Booking and field operations

Phases 5.1–5.10 merged through PR #8. Phase 5.11 adds chef-managed teams on a separate branch. Pricing and settlement stay in Phase 6. Live rollout requires separate approval.

1. [5.1 Retry-safe booking creation](docs/phase-5-1-booking-retries.md) — transactional request keys for single-chef bookings.
2. [5.2 Verified destination and route](docs/phase-5-2-verified-destination.md) — bind bookings to saved entrance revisions, recheck travel and require consent for changes.
3. [5.3 Calendar holds](docs/phase-5-3-calendar.md) — versioned availability, adjacent travel, local time zones, hold expiry and release.
4. [5.4 Team reservations](docs/phase-5-4-team-reservations.md) — reserve all assigned professionals together or release the entire request.
5. [5.5 Recurring visits](docs/phase-5-5-recurring-visits.md) — schedule and manage individual occurrences with explicit acceptance.
6. [5.6 Dispatch and arrival](docs/phase-5-6-dispatch.md) — departure, delays, check-in and customer verification.
7. [5.7 Service and completion](docs/phase-5-7-service.md) — handover evidence, confirmation and exception reporting.
8. [5.8 Changes and cancellations](docs/phase-5-8-changes.md) — rescheduling, no-shows, replacements and simulated cost impacts.
9. [5.9 Operational recovery](docs/phase-5-9-recovery.md) — private visit disputes, escalation, decisions, appeals and recovery drills.
10. [5.10 Release review](docs/phase-5-10-review.md) — regression, permissions, concurrency, privacy, rollback and merge checks.
11. [5.11 Chef collaborations and team management](docs/phase-5-11-chef-collaborations.md) — invitations, shared schedules, customer team selection and reserved lineups.

## Phase 1.6 decisions

A customer can submit one whole-star rating from 1 to 5 per completed booking after the chef confirms payment. A comment is optional and limited to 1,000 characters. Customers can review from payment or return through order history. Signed-in customers see the author's display name, profile image, rating, comment and date. The chef's average is rounded to one decimal from the underlying ratings. General site testimonials are separate.

No historical reviews are rewritten. Check for legacy inconsistencies before release.
