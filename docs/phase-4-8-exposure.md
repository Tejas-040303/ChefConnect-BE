# Phase 4.8 — Home visit exposure balancing

Enable VISIT_BALANCING=true alongside VISIT_RANKING=true and the [home visit discovery prerequisites](phase-4-6-discovery.md) in backend/.env. Restart all API instances. Balancing is off by default. Setting it to false restores the Phase 4.7 order without changing reviews or bookings. Restart any paginated searches after changing modes.

## What changes

Phase 4.7 always started with the same five IDs for a fixed shift. The new search reads sorted IDs for active, verified, available profiles listing that shift. A customer-specific starting position advances one place each UTC day. A full rotation checks each profile equally often in the first group for a constant pool and daily searches. Individual availability, identity, workload and travel checks still run before showing any chef. A search can return an empty group with more candidates to check.

A continuation token binds the position to the day, customer, search inputs, saved entrance revision and ordered ID pool. A change prompts a fresh search. The token carries no raw ID and grants no access. Each page still goes through authentication and fresh eligibility checks. Each request reads up to 5,001 IDs, with a 1.5-second query limit, and checks at most five profiles in detail. Above 5,000 matching profiles the preview reports unavailable rather than silently excluding later IDs. Load-test dense regions before rollout.

[Ranking](phase-4-7-visit-ranking.md) still uses saved cuisines and recent reviews. Starting with the highest remaining score, group chefs within 0.10 points of that score and retain the rotated order within the group. Repeat with the remaining chefs. The threshold is a pilot assumption. A sequence of small differences cannot expand a group beyond that threshold. A ranking outage preserves the checked candidates in scan order without recommendation claims.

## Reproduce the evaluation

From the repository root run node e2e/check.mjs for the full regression or node e2e/visit-exposure.cjs for the standalone comparison. Both generate e2e/reports/visit-exposure.txt locally. The standalone comparison uses synthetic data and requires no database or credentials.

| One search per day for 30 days, 15 equally scored chefs | Phase 4.7 | Phase 4.8 |
| --- | ---: | ---: |
| Distinct chefs in the first group | 5 | 15 |
| First-group appearances per chef | 0–30 | 10 |
| First-place appearances per chef | 0–6 | 2 |

A second fixture gives every third chef a matching cuisine. In both modes a matching chef leads on all 30 days. The number of distinct matching chefs reaching first place increases from two to five.

These checks measure candidate placements under controlled inputs. They cannot establish equal impressions, income, acceptance or fulfilment. Real traffic varies by day, eligibility, customer preferences, group position and local filters. The preview does not collect customer impression logs. Before wider rollout, review aggregate exposure and booking outcomes per eligible opportunity by region, chef tenure and group position, alongside latency and relevance. No global ranking, team placement or live rollout is enabled here.
