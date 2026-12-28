# Phase 4.1 — Regional service catalog

Use the [service boundaries](phase-3-1-business-model.md) to preview categories before discovery. The server is authoritative. The region parameter selects a catalog for inspection only. It proves neither residence nor serviceability. Existing checkout is unchanged. Do not use a preview response as permission to book.

## Local setup

Add these two lines to backend/.env for an isolated preview and restart the API. Preserve existing settings. Use single-line JSON.

~~~dotenv
MARKETPLACE_PREVIEW=true
MARKETPLACE_REGIONS='[{"region":"demo","services":["home_visit","recurring_home","meal_delivery"]},{"region":"other","services":["meal_delivery"],"ingredientPickup":true}]'
~~~

Only the exact string true enables preview. Region IDs use 1–64 lowercase ASCII letters, digits, underscores or hyphens with an alphanumeric first character. Service arrays allow unique IDs only. An empty array lists no services. Duplicate regions, unsupported fields, unknown services or malformed settings disable the entire preview. Check the startup warning. Set MARKETPLACE_PREVIEW=false and restart to roll back. No database changes are needed.

## Customer request

Send GET /api/v2/services?region=demo with the existing customer Bearer token. Never store tokens in source or reports. The response has version 1, region, preview true, bookingEnabled false and a services array. Each service includes its id, label, schedule, location and ingredientSources.

| ID | Schedule | Location | Ingredient sources |
| --- | --- | --- | --- |
| home_visit | single | household | customer or chef |
| recurring_home | fixed_series | household | customer or chef |
| meal_delivery | single | kitchen | chef by default. Customer pickup requires ingredientPickup true in the same region |

The pickup option represents collection of customer-supplied ingredients. It requires delivery in the service list and stays subject to future custody and safety approval. Teams and memberships remain excluded.

Expect 404 when disabled or region unknown, 400 for missing or malformed region, 401 for missing authentication and 403 for a different role when enabled. No UI, payments, identity migration or recommendations are activated.

## Verification

Run node --test backend/test/marketplace.test.js and node --test e2e/auth.test.cjs from the repository root with backend and e2e dependencies installed. Both suites are discovered by node e2e/check.mjs. The API test sets its own synthetic region and uses temporary MongoDB.
