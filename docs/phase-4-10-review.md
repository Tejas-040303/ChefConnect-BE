# Phase 4.10 review and merge checklist

**Status — verification pending.** The Windows report for be426e2 showed 143 passes, no failures and no skips. That run predates this cleanup. A successful development merge does not authorize live marketplace rollout.

## Review findings

- General directory suggestions queried all orders and dishes, used unpaid activity and could suggest unavailable chefs. The revised endpoint uses paid completions only, projects customer and chef IDs for history, and checks availability, verification, active status and the configured professional filter. It scores at most 50 recent personal orders, 150 shared bookings and 500 orders across up to 30 peers. In the absence of history it uses cuisine, experience and ratings. This can change the order of suggestions. Directory suggestions do not establish serviceability.
- The directory no longer populates unused dishes and schedules. Directory, chef order and admin order error responses omit internal exception messages. Before deployment, check that operational logs have appropriate redaction and retention.
- Two partial order indexes support paid history queries. Check query plans and index creation on staging. Index builds require capacity. The general directory still scans eligible chef summaries and needs pagination for larger markets.
- The admin identity router follows requireAdmin. Private entrances are owner scoped and revision checked. Visit discovery needs enforced identity and capacity, travel preview and configured service zones. Ranking and balancing require their own flags. Keep the preview off unless its operating assumptions have been checked. Verify environment settings on each server.
- No package dependency versions changed in the Phase 4 comparison. A fresh dependency audit is still required.

## Checks before merge

1. Run `node e2e/check.mjs` at the branch tip. Review latest.txt, visit-exposure.txt and discovery-performance.txt in e2e/reports. Include the new directory tests and existing admin, identity, discovery and booking journeys.
2. Run `npm audit --omit=dev` and `npm audit` in backend and frontend. Run the full audit in e2e. Triage production findings separately from build and test tools. Avoid forced upgrades.
3. Review the branch comparison and CI results. Get owner approval before merging. Keep main unchanged while these checks are pending.

## Operational boundaries

- Discovery checks saved entrances. Booking still uses a typed address and fixed travel allowance. Enforce a verified destination, real connecting routes, regional clocks and recalculation on changes before promising visits. Review recipe estimates, safety and workload rules. Team and recurring assignments require separate validation.
- The exposure report measures simulated placement. The discovery benchmark uses a temporary replica set and a simulated road provider. Neither establishes regional fairness or sustained live throughput.
- Use a clean production database with independent credentials. Never promote the development database, shared demo passwords or synthetic approvals. The demo_imports manifest tracks original fixtures only. Review later orders, messages, uploaded assets and external integrations separately. Do not delete development data as part of this review.
- For rollback, disable visit balancing, ranking and discovery first. Keep existing booking protections in place. Do not silently disable identity or capacity enforcement to recover search. Preserve accepted bookings and payment history.
