# Phase 5.1 — Retry-safe booking creation

A customer can lose the response after MongoDB has committed a booking. The single-chef form generates a random request key and reuses it when the same details are submitted again from the open form. A changed submission uses a fresh key. The form times out after 20 seconds. After a reload, check My bookings before submitting again because the browser keeps the key only in component memory.

## HTTP contract

- Both POST /customer/cheforder and POST /customer/cheforder/create_order accept the same Idempotency-Key header. Use a new unpredictable 16–128 character value containing letters, digits, underscores or hyphens for each intended booking. Existing clients without this header retain their original behavior.
- Authentication and customer access still apply. A successful new request returns 201. A matching retry returns 200 and Idempotency-Replayed set to true. It returns the same order ID with the current state so cancellation or completion remains visible. Replaying never extends the pending timer.
- Changing valid details under a committed key returns 409. Malformed inputs may fail validation earlier. Object property order does not matter. Array order, omitted fields and field values do matter. Failed validation does not consume a key.
- A customer cannot fetch another customer's order by reusing their key. Customer identity comes from the authenticated request. When a stored reference no longer resolves for that customer the response is 404.

## Storage and rollout

BookingRequest uses the default unique MongoDB _id index on a digest of the customer and key. The booking transaction writes the mapping and the order together. The mapping contains an order reference and a payload fingerprint. It stores no raw request key, address or food preferences. No backfill, feature flag or change to existing orders is required. A replica set and write permissions for the new bookingrequests collection are required. Include this collection in backups and account deletion reviews. Mappings do not expire automatically.

Only the winning request attempts to notify the chef. Durable alert delivery across process crashes remains open. This change does not reserve multiple people or bind a verified address. Deploy the API before the frontend and keep API versions consistent during rollout. Rolling back the API removes retry protection. Preserve existing mappings.

## Verification

Run node e2e/check.mjs. The booking API suite tests both creation routes, concurrent retries, alert counts, key validation, corrected price, customer isolation, changed payloads, unchanged expiry and replay after cancellation. The browser journey checks that the form sends the key.
