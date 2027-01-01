# Phase 5.11 — Chef collaborations and team management

Verified chefs can build a private team, invite colleagues and publish a shared schedule. Joining gives the lead permission to list a chef’s name and shared shifts. Each chef still accepts each visit separately.

To try two sample teams and one invitation without changing your configuration, run `node e2e/demo.mjs --teams` from the repository root. See the [demo accounts](../e2e/DEMO.md#try-chef-teams).

## Enable in development

Set `CHEF_COLLABORATIONS` in `backend/.env` and restart all backend instances. Use the same mode on each instance, a MongoDB replica set and matching frontend and backend versions.

| Mode | Available features | Prerequisites |
| --- | --- | --- |
| `off` (default) | Hide team management and stop new chef-managed reservations. Existing visits stay visible. | Keep booking checks active for outstanding visits. |
| `manage` | Create private teams, invite, join, decline, leave, remove members and archive. | [Professional identity](phase-4-2-professional-identity.md) set to `PROFESSIONAL_IDENTITY=enforce`. |
| `enforce` | Also publish teams and accept customer requests. | All of the above plus [booking travel](phase-5-2-verified-destination.md) with `CAPACITY_MODE=enforce`, `BOOKING_TRAVEL=enforce`, private locations, home visit zones and working road routing. |

Check the indexes on `chefcollaborations` before rollout, including the unique active team name per lead. The [operator’s fixed roster](phase-5-4-team-reservations.md) is independent and appears as “House team” when configured. Leave `TEAM_CHEFS` empty for a new chef-managed setup. Drain existing fixed-roster holds before removing that setting.

## Rehearse with test accounts

1. Use two active, verified chefs with distinct approved, unexpired professional identities. Sign into separate browser profiles. In **Teams** at `/chef/teams`, one chef creates a team and searches for the other by the first two or more characters of their name.
2. The other chef opens **Teams** to join or decline. Invitations expire after seven days. Pending invitations count towards the five places, including the lead. Leads can withdraw invitations. Only the lead sees outstanding invitations for other people.
3. For booking, both chefs must be available and save an operating base and travel limits in Settings. Give both the same working day and exact shift, for example Monday 09:00–12:00, with positive capacity. The lead can publish once two to five members share a shift of at least two hours.
4. A customer opens **Teams** at `/customer/collaborations`, chooses a lineup, selects a future shared shift and confirms their saved entrance. Each request covers a two-hour visit for one to eight guests. Shared shifts are provisional. The server checks every chef’s identity, schedule, calendar, route and capacity before reserving everyone together.
5. Each assigned chef opens **Current orders** at `/chef/order` to respond. Everyone must accept by the displayed deadline, at most five minutes. A decline, pending cancellation or expiry releases the whole hold.
6. Leave the team from the second chef account. After refresh, verify the listing has disappeared and the booked visit still has both chefs. The lead must explicitly publish a new eligible lineup.

## Changes and rollback

- Joining, leaving or removing a member automatically pauses the listing. A lead can pause or archive a team. Archive is permanent. An old selection cannot book a newly published edition.
- A pending or confirmed reservation keeps its original members even after team changes. Membership edits never transfer, remove or accept existing work. Handle existing commitments through the visit controls.
- To stop new managed bookings, switch to `manage` or `off`. These settings preserve saved publication status. Pause listings before re-enabling if they should stay hidden. Keep identity, routing and calendar checks running until existing visits are resolved.
- Invitations are in-app. This phase does not send invitation emails, quote a team price, take payment or split payouts.

Run `node e2e/check.mjs` from the repository root. It uses disposable accounts, temporary MongoDB and simulated travel. The report at `e2e/reports/latest.txt` includes the API and browser checks. No changes to your development database or live provider credentials are required.
