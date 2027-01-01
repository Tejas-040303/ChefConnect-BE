# Weekly home visits

This pilot schedules a fixed series with one chef. Each date is a normal order. It has its own availability, chef decision, payment, receipt and review eligibility. No subscription, automatic renewal, advance charge or recurring discount is created.

## Enable in staging

1. Configure [enforced travel and private entrances](phase-5-2-verified-destination.md) and the [service calendar](phase-5-3-calendar.md). Run all API instances against the same MongoDB replica set with the same settings. Verify that the unique partial index on occurrence series, position and revision exists.
2. Include both home_visit and recurring_home in the relevant MARKETPLACE_REGIONS services array. Leave other regions unchanged. Increment the affected travel zone version when changing policy. Use an approved router.
3. Set RECURRING_VISITS=enforce in backend/.env and restart the API. Default off keeps checkout single-visit. Turning it off stops new series and moves. Keep routing, service eligibility and capacity active until existing commitments finish. Pending visits can still be cancelled independently.
4. Run `node e2e/check.mjs` without configuration changes to use synthetic addresses, simulated routes and disposable accounts instead.

## Customer and chef flow

- Choose a chef, menu, guest count, start date, shift and saved entrance. Select Repeat weekly. Four dates are initially selected. Choose two through eight occurrences across the displayed eight weeks. Skipping a week does not incur a charge. The same dishes, quantities, duration and per-visit price apply to every selected date.
- Check availability. A dated error identifies the first conflict. Remove that date or revise the selection, then check again. Review the selected dates, per-visit amount and combined total before submitting.
- A preview holds nothing. One transaction places every selected date on the shared calendar or rolls back the entire request. Repeating a successful request key and payload returns the original order IDs. Existing solo and team bookings count toward capacity.
- Each pending request expires within five minutes or by departure. Chefs respond to individual dates. Partial chef acceptance is possible and does not create an obligation for declined dates.
- In Bookings, open Change this visit on a pending date. Skip releases only that date. Move requests the same weekday and shift within seven weeks of the original date. The original order is cancelled only if the replacement passes current checks and is created successfully. The replacement retains the series and position, increments the revision and requires fresh chef acceptance.
- Confirmed visits cannot be moved or skipped here. Changing the chef, entrance, menu or price needs fresh checkout. Team recurrence, bulk pauses, holiday feeds, menu rotation and post-confirmation changes are outside this increment. The service uses the deployment time zone.

## Verification

The booking API tests cover feature gating, duplicate dates, late conflict rollback, exact retries, changed payloads, ownership, failed moves, versioned replacements, skips and acceptance. The browser journey checks that an intentionally omitted week does not produce an order.
