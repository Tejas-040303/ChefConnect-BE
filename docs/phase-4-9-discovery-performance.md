# Discovery performance and resilience

The existing home visit flags control this change. Search remains provisional. Reservation and confirmation still use their own calendar checks. No new secrets or services are required.

## Request limits

- A page checks at most five candidates. Their profiles, approved identities, available dishes and nearby commitments are read in one MongoDB snapshot. Location reads are batched and revisions checked again before returning results.
- A compound index supports filtering by active status, verification, availability, weekday, working day and shift start. If automatic index creation is disabled, have the database operator review and deploy the Chef schema index. Check explain plans on representative data before rollout.
- The balanced scan accepts up to 5,000 candidate IDs. A larger pool returns HTTP 503. Narrow the candidate pool by service zone in a future rollout before exceeding this ceiling. The limit applies to the scan before identity and route checks.
- A single API process allows six simultaneous discovery searches in addition to the existing per-customer rate limit. Each search has a 12-second response deadline. Overload and dependency errors return HTTP 503 with Retry-After set to five seconds. Timed-out work keeps its slot until it settles. The deadline stops further stages but does not forcibly cancel all active database operations.
- Identical directed road lookups share only their in-flight promise. They are discarded on success and failure. Road checks retain their five-second provider timeout. Missing routing data cannot produce an eligible page. Ranking failures keep the eligible group without recommendation labels.
- The server returns no-store responses. Search eligibility, personal preferences and final ranked results are never cached across requests.

## Reproduce the checks

Run `node e2e/demo.mjs --check` from the repository root for a disposable rehearsal. The full `node e2e/check.mjs` suite also runs it. See `e2e/reports/discovery-performance.txt` for the timestamp and timing results. Check the regression report for the pass/fail status before using the timing file.

The benchmark sends four rounds of five simultaneous customer requests to the local API with a synthetic 15-chef marketplace and simulated routing. Each request must return five distinct provisional matches. The report uses wall-clock response times and nearest-rank percentiles. After timing, a separate boundary check uses synthetic shift records to exercise the 5,000 and 5,001 scan sizes. That test does not measure throughput with 5,000 fully populated profiles.

These are development checks. They do not measure Atlas latency, live routing, browser rendering, multi-instance limits or sustained production traffic. Review API concurrency, provider quotas, database query plans and peak regional load before launch.
