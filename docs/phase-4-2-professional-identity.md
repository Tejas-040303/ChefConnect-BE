# Phase 4.2 — Professional identity

This development feature implements manual review for the [identity design](phase-3-5-chef-identity.md). One approved chef account owns a stable Professional ID and calendar version. A second applicant with a known reference goes to review. No orders, chats, sessions, funds or login rights transfer. Matching depends on a trustworthy source issuing the same opaque UUID for the same person. Different UUIDs can evade this check. Shared phones, addresses or networks never decide a match.

## Local rehearsal

Set PROFESSIONAL_IDENTITY in backend/.env and restart every API instance. This setting is independent of MARKETPLACE_PREVIEW. Use a transaction-capable MongoDB replica set. Keep all instances in the same mode.

| Value | Effect |
| --- | --- |
| off or omitted | Legacy booking rules, no review controls. Default |
| review | Admin review and chef status enabled. Existing booking eligibility remains unchanged, including for unresolved cases |
| enforce | Also require current primary identity for discovery, recommendations, details, new reservations and chef or admin confirmation. Existing verification, active status and booking checks remain in place |

1. Start with review in a disposable development database. Under Admin → Track User, filter by identity state and expand Details for a chef. Existing chefs appear pending automatically. Never bulk-approve from a prior verification flag.
2. For synthetic tests only, generate a UUID with PowerShell `[guid]::NewGuid().ToString()`. Use the same value for both test accounts representing one person. Keep the reference in a restricted test register for renewals. Never enter a government ID, email, phone, document image or password. For real use an independently verified registry and regional approval are prerequisites.
3. Choose an expiry after the planned service and a decision reason. Approve the first identity and verify the chef through the existing separate control. Reusing that UUID on a second account must result in duplicate. Reviewers can reject or reopen the applicant after independent investigation. Do not issue a new reference to bypass a match.
4. Review every current and upcoming chef assignment before enforcement. Reconcile outstanding orders, expiries and pending holds. Enable enforce only in the controlled environment. Confirm unapproved listings disappear. A credential must cover the entire selected shift. Legacy booking times still use the existing India offset pending regional scheduling.
5. Suspend the professional from Details. Check that both confirmation paths refuse a pending request. Professional suspension pauses new work while keeping the account accessible for support and appeals. Use existing account suspension separately for session compromise. Escalate active work to dispatch manually. Do not silently cancel confirmed orders.
6. A signed-in chef can request review on the kitchen home page for a rejected, duplicate, expired or suspended decision. Use the Appeals filter. Assign a different reviewer operationally. The software does not enforce reviewer separation yet. Restore only after resolution. Renewal requires the original UUID and does not lift suspension.

## Data and API

- Professional stores the unique reference, unique primary account, expiry, suspension, eligibilityVersion and calendarVersion. Check both unique indexes before enabling writes. The professional ID is the future calendar key. Booking transactions serialize on this record. Interval capacity remains future work.
- IdentityReview is keyed by chef account. A candidate match is separate from an approved link. IdentityDecision records the actor, reason, revision, time and outcome. Restrict database access and backups. Review references are excluded from returned summaries.
- GET /admin/track-user adds identity state when enabled. POST /admin/identity/:id requires the existing admin cookie and X-Admin-Request header. Send action, revision and reason, plus reference and expiresAt for approve or renew. Refresh on 409. Stale actions cannot silently overwrite a later decision.
- GET /chef/chefhprofile/me includes a limited self summary. POST /chef/chefhprofile/identity-appeal uses the authenticated chef and current revision. No applicant can select another account through this route.

## Tests and rollback

Run `node e2e/check.mjs`. The automated journey enables enforcement on its own temporary database and approves a synthetic chef. The booking API suite also exercises collision races, stale decisions, disclosure limits, appeal retries, expiration and suspension.

Before moving back to review or off, pause new booking traffic. Those modes remove identity enforcement. Preserve identity records and existing orders, reconcile all in-flight decisions and verify eligibility before reopening. No deletion or irreversible backfill is required. Never treat a successful rehearsal as permission to enable real bookings.

Remaining gates include a trusted identity source, two-reviewer overrides, controlled account consolidation and separation, automated dispatch escalation, full service and region credentials, privacy review and migration rehearsal. No new KYC provider or real identity documents are involved.
