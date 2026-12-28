# Phase 4.7 — Ranking provisional home visits

Enable VISIT_RANKING=true in backend/.env alongside the [Phase 4.6 prerequisites](phase-4-6-discovery.md) and restart all API instances. Leave it false for unranked discovery. This development preview does not change general directory recommendations, team search, pricing or booking approval.

## How ordering works

1. The existing discovery checks establish eligible candidates. Only these IDs enter ranking. Each group scans at most five profiles. The next cursor stays tied to the underlying scan, so ranking cannot move a profile between groups.
2. For each candidate use up to 30 recent review records created in the last 180 days. The review submission flow requires paid completion. Ignore invalid ratings and future records. Add five four-star observations before averaging to reduce volatility for new chefs. This baseline is an internal estimate and never changes the displayed public rating.
3. Round the adjusted average to hundredths and add half a star for one or more exact, case-insensitive matches with saved cuisine preferences. A cuisine match makes no claim about dietary or allergy safety. A missing profile or empty preferences leaves review ordering alone.
4. Rotate equal scores in stable ID order each UTC day. This equalizes turns within a stable tie group only. Earlier ID pages can still receive more exposure.
5. Return ordered IDs with short reasons. Show strong recent reviews only for at least three recent ratings and an adjusted average of at least 4.25. Never send internal scores, review histories or profile preferences. A ranking read failure restores the original eligible group without reasons. A failed travel or location check still blocks results.

## Verification and rollout

Run node e2e/check.mjs from the repository root. Check the authenticated mobile search, outage fallback, eligibility, cold starts and rotation tests. Switch VISIT_RANKING back to false and restart for rollback. No migration is required.

These weights are pilot assumptions. Before enabling live recommendations, audit historical review provenance and compare exposure, acceptance, fulfilment and query latency by region and group position. The automated checks do not measure market outcomes or validate global ranking.
