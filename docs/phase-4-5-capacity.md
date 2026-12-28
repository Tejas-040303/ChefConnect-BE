# Single-chef visit capacity

This pilot covers the existing one-off booking flow. Restart every API instance with the same settings in backend/.env. Keep the deployment off until existing commitments, identity coverage and estimates have been reviewed.

| CAPACITY_MODE | Behaviour |
| --- | --- |
| off (default) | Existing shift cap and duplicate checks. Preview route returns 404 for customers. |
| preview | Customers can check estimated availability. Existing reservation rules remain in effect. |
| enforce | Requires PROFESSIONAL_IDENTITY=enforce. Checks reservations and acceptance by chefs or admins, even if the customer skips the preview. |

After choosing dishes, guests, duration, date and shift, select **Check availability**. The authenticated POST /customer/cheforder/availability accepts the booking fields without price or address. It returns estimated work and one-way buffer minutes. It never holds capacity. Changing the selection clears the result.

## Pilot assumptions

The policy in backend/services/capacity.js assumes 10 minutes for setup, 14 for cleanup and one per guest. Each dish takes 20 minutes per batch of four portions, rounding up the larger of guest count and ordered quantity. A visit reserves the entire requested time. Work must fit inside that time and the visit must fit inside the shift. A fixed 30 minutes before and after counts as duty and can extend beyond the onsite shift. A 30-minute break resets the six-hour continuous limit. Duty may total at most ten hours per rolling 24 hours.

A pending request lasts up to five minutes or until departure, whichever comes first. Pending holds, confirmed visits and completed visits consume time even across calendar days and shift edits. Cancelled, rejected and expired requests release capacity. The chef and professional writes serialize competing reservations. Acceptance rechecks the active shift and excludes the order itself. After a conflicting shift change the customer can cancel or let the hold expire and rebook.

## Limits and verification

These are development estimates. The booking flow still uses IST and one primary chef profile. The separate Phase 4.4 route preview cannot guarantee travel to a typed address. Before rollout, bind bookings to verified locations and actual adjacent routes, calibrate recipe times, review historical conflicts and account links, and validate regional working limits. This check does not schedule teams, recurring visits, shopping, equipment or allergen separation.

Run node e2e/check.mjs from the repository root. The browser journey enables enforcement with disposable accounts. The API regression races two customers against a five-order shift, changes the shift by 15 minutes and checks cancellation and expiry. To roll back, switch to off and restart all instances. Existing orders remain intact and the additional checks stop.
