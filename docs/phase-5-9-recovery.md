# Visit support and operational recovery

Use the staging setup from [Dispatch](phase-5-6-dispatch.md) and [Service](phase-5-7-service.md). The API needs transactional MongoDB. Deploy the API and frontend together. The visit support routes use existing sessions and require no new secrets. Keep support staffed through open cases and appeals, including when new bookings are disabled.

## Customer and chef workflow

1. Leave an unsafe situation and contact local emergency services immediately. The in-app safety queue needs a human operator. It cannot dispatch emergency help.
2. During a tracked visit, report an arrival or service problem, including a [no-show](phase-5-8-changes.md). A successful stop creates one case for that visit and assigned chef in the same transaction. A failed save leaves the earlier state intact. Never continue unsafe work because a save failed. Contact support through the independent channel and provide the visit reference.
3. For completed or cancelled bookings, open the booking details as a customer or Current orders or History as a chef and select **Get help with this visit**. In Teams, choose the affected chef. Each weekly date has its own reference. A repeat submission for the same visit and chef directs you to the existing case.
4. Open **Visit support** in Bookings or Current orders. Select the case ID to read your submissions and shared updates, send a private reply, or flag a safety concern. Check back for the next update in device time. The other party can see the existence of a case and its progress. Private statements and staff notes stay out of their thread. The original visit status and dispatch events remain visible as before.
5. Either participant may request one independent review of the decision within seven days. This reopens the case for a different reviewer. A final decision preserves the original record. It never reactivates the visit or moves money.

## Shift checklist

- Refresh the operations overview for open, safety and overdue counts. Open **Track Order → Visit support**. The queue refreshes every 30 seconds. Check every page and claim unassigned cases. For earlier stops without a case ID, expand Visit alerts, select **Open case for earlier stop**, then refresh cases. The original dispatch timeline remains available in the alert while it is active.
- Handle safety immediately. Notify the designated safety lead through the staffed channel, separate parties if needed and follow the [safety procedure](phase-3-9-safety-compliance-and-insurance.md). Never ask a person to return to an unsafe location or contact an alleged aggressor.
- Read both accounts privately. Record evidence references and handoff reasons in internal notes. Do not copy private details into updates or decisions. Never request banking credentials or home footage. Keep any evidence outside public image storage.
- Use **Share update** for progress visible to both participants. **Escalate to shift lead** records a private handoff and returns the case to the queue. The outgoing operator must obtain acknowledgement from the backup. An overdue case is flagged on read and another eligible admin can take it over. Notes and participant replies do not extend deadlines.
- **Resolve case** requires a shared explanation. For a stopped visit, explicitly confirm ending service. This cancels an unpaid stopped visit without marking it complete. For a team, wait until all members have either accepted handovers or recorded stops. Each stopped member needs a separate decision. Only the final decision cancels the reservation. Any accepted handovers remain in the record. No decision alters a paid receipt.
- Use **Show decisions** or search by case ID to review history. An appeal returns to the open queue. The original decision maker cannot claim or decide it. Check for unresolved handoffs and overdue updates before leaving a shift.

## Pilot settings and release limits

| Case | Target for the next update |
| --- | --- |
| Safety | Immediate escalation, update within 15 minutes |
| Stopped visit, manual escalation or appeal | 1 hour |
| Other post-visit requests | 24 hours |

These pilot defaults are defined in `backend/services/recovery.js`. Have operations and legal approve the targets, seven-day appeal window and response policy for each launch region. Each participant can send up to 30 ordinary replies per case. Messages are text only, up to 1,000 characters.

The application records actor IDs, actions, messages and server times in a revision-checked case history. It exposes no editing or deletion endpoint. Access requires an active account. All authenticated admins currently have access. Before launch, provision an independent reviewer, a named backup, restricted staff access, privileged access logging, retention rules, paging, and a separately verified contact route for suspended accounts and failed submissions. Bootstrap signup creates only the first admin. Never share an admin login to decide an appeal.

This workflow records support decisions. Staff must arrange any follow-up, reimbursement or safety response separately. Fee calculation, refunds and settlement remain in Phase 6. A stopped booking cannot be resumed from the case. Rebooking requires a fresh capacity and travel check. Keep the database and case history if rolling back the UI. Reconcile open stops and decisions before restoring service.

## Recovery drills

Run `node e2e/check.mjs` at the repository root. The disposable replica set and browser suite use generated accounts and simulated payment. Review `e2e/reports/latest.txt` for individual results.

- Interrupt case creation. Verify that the stop rolls back and that a pre-existing stop imports only once.
- Race two reviewers, retry a stale action, and check owner permissions. Attempt to read a teammate's private case and a stranger's case.
- Simulate a missed deadline, hand off the case, and check independent review and appeal expiry.
- Resolve a team stop during an active assignment. Confirm that the reservation remains protected until all members reach safe outcomes.
- Open a case on a paid visit, exchange private responses, share a decision and appeal in Chromium. Verify that the receipt and completed order remain intact.
