# Phase 3.10 — Architecture and migration decision

**Recommendation: proceed with isolated Phase 4 development.** Keep new features off by default. Production data changes, recommendation exposure and pilot launch require separate decisions. No operator sign-off or real-data migration is recorded here.

## Baseline at 37702f4

- [Chef](../backend/models/Chef/ChefSchema.js) stores profile and schedule information against an account. Retain account IDs for authentication and historical attribution. A verified account alone cannot establish one physical person.
- [Order](../backend/models/Chef/OrderSchema.js) combines service state, address, allergy information, numeric total, payment attempts and receipt. Its date/start index cannot establish exclusive intervals. Preserve order IDs, receipt numbers and original amounts.
- [Reservation](../backend/services/booking.js) serializes via the chef document and counts occupied starts. It interprets the service clock with a fixed UTC+05:30 offset and stores a rupee total after calculating paise. Treat the date as a legacy service-date label. Never apply this offset globally.
- [Payments](../backend/services/payments.js) and [API tests](../e2e/booking.test.cjs) use order-level state transitions. Acknowledged cash and UPI claims cannot establish bank settlement. Preserve their provenance.

## Architecture

Keep one Node application and transactional MongoDB replica set. Use modules within the existing backend so identity checks, calendar reservations and booking changes can commit together. React sends intent. Express handlers authenticate, authorize object access, validate input and return explicit role-specific fields. Services own business rules and writes. Workers process durable notifications and provider actions after commit. Keep route, verification, storage and payment providers behind replaceable adapters.

### Proposed collections and indexes

Use ObjectId references, UTC instants, IANA zone plus local service date, schemaVersion and optimistic revision on mutable records. U means unique. Check duplicate candidates before enforcing unique indexes.

| Owner | Records and relationships | Primary access paths |
| --- | --- | --- |
| Identity | professionals own calendars. accountLinks map accounts to people. identityClaims hold restricted issuer references. assignments join people, kitchens, services and regions | U active accountId via partial index, U issuer + namespace + subject for present claims, personId + status |
| Supply | regions version boundaries, rules and currency. offerings reference kitchen, menu revision and service. privateLocations hold confirmed GeoJSON points in longitude, latitude order | U regionId + version, regionId + service + active, 2dsphere on validated point. Use coarse search followed by routed feasibility |
| Safety | approvals scope credential and insurance versions to entity, activity, zone and validity. evidence lives in restricted storage with access logs | entityId + scope + expiresAt, status + nextReviewAt |
| Planning | resourceCalendars identify people, kitchens, appliances and couriers. blocks join resources to occurrences with units, start, end and expiry. batches track portions, ingredients and custody | U resource key, resourceId + start + end, status + expiresAt, batchId + occurrenceId |
| Booking | series contain dated occurrences linked to immutable quote and eligibility snapshots, assignments, private destination and ordered events | U seriesId + ordinal for recurring visits, U legacyOrderId where present, customerId + start, U occurrenceId + sequence |
| Finance | quotes version plan, currency, itemized fee bases, payer, payee, consent and expiry. journals group balanced immutable entries and linked adjustments. paymentAttempts retain provider provenance | U quoteId + version, U provider + eventId for provider events, journalId + currency, occurrenceId + createdAt |
| Support | cases link incidents, affected occurrences or batches, obligations, claims and appeals. audit events record actor and evidence access | owner + status + dueAt, batchId, U caseId + sequence |
| Reliability | commands store request fingerprint and result. outbox stores durable delivery attempts. migrationMap tracks input revision, target and review reason | U actor + operation + key, U eventId, status + nextAttemptAt, U source + sourceId + targetVersion |

Keep precise coordinates, allergy details, identity evidence and banking references out of public listings, routine logs and notification payloads. Apply [Phase 3.9](phase-3-9-safety-compliance-and-insurance.md) access and retention decisions before real data. Check query plans on representative volumes. Never use TTL deletion to decide hold expiry or remove receipts.

### Proposed API contracts

Retain existing paths including /customer/cheforder and /chef/customerorder for legacy orders. Introduce these routes under /api/v2 behind server flags. No endpoint below is active from this change.

| Method and path | Authority and request | Result |
| --- | --- | --- |
| POST /serviceability | Customer supplies owned location reference, service, requested window and requirements | Decision, region version, safe reason and alternatives |
| POST /discovery | Customer sends decision reference, scope and cursor | Public offering cards and provisional windows. Exclude ineligible results before ranking |
| POST /quotes | Customer selects offering, portions, ingredient source and dates | Server-calculated lines, currency, expiry and quote version |
| POST /holds | Customer submits quote reference, version and accepted dates | All occurrence IDs and server expiry, or no reservation |
| POST /occurrences/{id}/actions | Assigned professional or owner submits permitted action, expected revision and reason | Updated state and revision. Replacement requires both consents |
| POST /cases | Participant references occurrence, issue and permitted evidence | Case reference and next update. Finance adjustments require a separately authorized command |

For mutations require an Idempotency-Key scoped to the authenticated actor and operation. Replay the original result only after rechecking access. Reject changed payloads under the same key. Return 401 for missing authentication, 403 for forbidden roles, 404 for inaccessible records, 409 for conflicts, 422 for invalid inputs and 503 for unavailable critical dependencies. Include a safe reason code and correlation ID.

### Atomic reservation

Compute a versioned route outside the transaction. Inside it, claim the request key, serialize all affected calendar documents in stable order and verify current identity, route, policy, quote and assignment versions. Recheck neighboring trips, rest, resources and live holds using server time. Intervals overlap when existing start < proposed end and existing end > proposed start. Sum units at every boundary. Commit all dates, stock, assignments, events and outbox records together. Bound series size before entering the transaction. Retry transient conflicts with fresh checks. Resolve unknown commit results by request key. Workers deduplicate delivery. Separate service, dispute and financial states.

## Migration runbook

1. **Inventory and backup.** Engineering records collection counts, unresolved references, status totals, receipt IDs, pending holds and sums by currency and payment state. Restrict access. Restore an encrypted snapshot to an isolated environment and measure recovery time and data loss against approved limits before cutover.
2. **Expand.** Add optional references, collections, indexes and validators behind disabled flags. Deploy readers compatible with old and new shapes first. Keep legacy orders authoritative during shadow operation. Capture a change-stream resume token before scanning. If history expires, restart the snapshot process.
3. **Project.** Process stable ID batches with checkpoints and deterministic map keys. Upsert only when the source revision is newer. Reconcile changes and deletions since the token. Route duplicates, unresolved professional links, ambiguous addresses, unsupported currencies and missing timezone evidence to restricted review. Never infer identity from contact details.
4. **Preserve history.** Copy original snapshots and payment attempts. Convert only exact representable minor units for a known currency. Never reprice old receipts. Keep legacy-only fields unknown if absent. Use documented legacy clock semantics for proven dates. Rebuild future commitments including pending expiries and block affected resources on unresolved conflicts.
5. **Compare.** Require every source to have one mapped outcome or a review record, zero missing receipts, zero unexplained money differences by currency, zero orphan assignments and zero double reservations. Never expose unresolved supply. Compare old and new eligibility on synthetic or consented examples and explain differences.
6. **Cut over by region and service.** Pause affected writes, drain outstanding work, replay through a recorded watermark and repeat reconciliation. Switch all entry points including admin, old clients and jobs to one reservation authority. Adapt compatible legacy requests or reject with an upgrade message. Prevent independent legacy writes to shared resources across regions. Resume only after sign-off.
7. **Rollback.** On any unexplained money delta, duplicate booking, privacy leak or unsafe eligibility, pause affected writes and ranking. Before cutover discard only run-owned shadow artifacts after verification. After cutover preserve the new journal, accepted bookings, unresolved cases and outbox. Route reads through compatible projections. Replay new events into the previous model only if lossless and reconciled. Otherwise keep affected writes paused and repair forward. Never overwrite later activity with a stale backup. Rehearse recovery before deleting any legacy fields.

## Evidence and decisions

Run from the repository root with backend and e2e dependencies installed. The architecture rehearsal uses synthetic records on a disposable MongoDB replica set and does not read backend/.env.

~~~powershell
node --test e2e/architecture.test.cjs
node --test e2e/booking.test.cjs
~~~

Node 24.22.3 and MongoDB 7.0.24 returned 5 passing architecture test nodes and 14 passing existing booking test nodes, including parent tests. The [rehearsal](../e2e/architecture.test.cjs) checks both travel directions, address consent, unsafe conditions, concurrent overlapping holds across linked profiles, an independent professional, repeated projection, quarantine and rollback of isolated fixtures. The existing suite ran in an earlier checkout with matching booking and payment services, chef and order schemas and booking test source. These are focused checks. No browser suite, real migration, production load or external provider drill was run.

| Decision | Evidence still required |
| --- | --- |
| Phase 4 development recommended | Begin 4.1 with service contracts, feature flags, professional links, reviewed assignments and private data projections. Add region and route adapters, then scheduling feasibility. Keep ranking disabled |
| Recommendation exposure blocked | Run the [dispatch drill](marketplace-readiness.md) against implemented APIs, including actual team assignment, road outage and address changes. Validate role privacy, regional clocks, fairness, fallback and query performance |
| Migration blocked | Engineering and Finance sign restored backup evidence, concurrent-write replay, projection parity, cutover rehearsal and post-cutover recovery. Dispatch resolves active conflicts |
| Pilot blocked | Release owner signs each P0 gate with Trust, Safety, Privacy, Legal, Finance and Operations evidence for the specific service and region |

Record approver, evidence link, environment, revision, decision date and retest deadline per gate. A design milestone does not authorize merging to main, moving live data or accepting customers.
