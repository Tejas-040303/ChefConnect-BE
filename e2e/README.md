# ChefConnect regression checks

Run this from the repository root after pulling changes.

```powershell
node e2e/check.mjs
```

This runs backend unit tests, admin, authentication, profile and booking API suites, a fresh React production build and the Chromium journey with generated accounts. It works alongside your development servers. The temporary build is removed afterward. No manual credentials or running servers are needed. On a fresh checkout, run `npm ci --prefix backend`, `npm ci --prefix frontend` and `npm ci --prefix e2e` first. Use Node 22.20 or newer. Initial downloads of Chromium and MongoDB need internet access.

## Read the result

- Upload **e2e/reports/latest.txt** for diagnosis. It contains the revision, test names, results, timings, failure categories and available source locations. Avoid sharing raw terminal logs or .env files.
- Open **e2e/reports/latest.html** in a browser to read or print to PDF. **latest.json** has the same data for scripts.
- Each run replaces the three ignored files. Copy the report before running again if you need a historical record. Check the timestamp if you interrupted a run.
- The command returns 0 only for a complete pass. API and backend suites continue independently after failures. Build failure skips the browser journey. A failed browser step skips dependent steps. Counts include the build, parent tests and individual subtests. Compiler warnings are visible in the terminal.
- For a detailed local failure trace run `node --test e2e/profile.test.cjs` or the other affected suite from the root. For browser failures use the interactive run below.

## Watch the browser journey separately

Use Node 22.20+. Run these commands from the repository root in PowerShell for the first run.

```powershell
npm ci --prefix backend
npm ci --prefix frontend
npm run build --prefix frontend
cd e2e
npm ci
npx playwright install chromium
npm test
```

The first run also downloads a MongoDB binary. Refresh the frontend build after changing the React code. Later runs only need `npm test` from this directory. Enter two different **test** email addresses and separate disposable passwords. Accept the example addresses with Enter. The password prompts are masked. The screens show the signup email addresses. Never use live credentials.

Chromium opens separate customer, chef and admin windows. Window placement depends on the desktop. The terminal lists each action. For unattended testing run `npm test -- --headless --generated`. A nonzero exit indicates failure. Open `last-run.html` for the role, result and duration of each step. `last-run.json` provides the same data for scripts. Both files are replaced on every run.

## What counts as a pass

- Both people sign up, try the other role’s dashboard, verify the redirect, log out, check that signed-out access is blocked and log in again.
- The customer saves contact data and changes the address. The chef creates a Monday schedule and paneer dish, edits the bio, saves a second edit with zero experience and a new dish price, then reloads. Signup creates the base profile documents.
- Both chef forms reject a negative dish price and overlapping Monday shifts. The dashboard also checks reversed hours, zero capacity, server-side validation recovery and availability after a reload.
- The test creates a disposable admin through the API. The admin signs in through the UI, verifies the chef, signs out and checks restricted access.
- The customer finds that chef, chooses the dish and a future Monday slot and submits a booking. The customer cancels, reloads and rebooks the same shift. The chef accepts and completes the second order.
- The booking API checks concurrent requests for one remaining opening, invalid dates, altered totals, cancellation, expiry, order history and repeated payment attempts. Run it alone with `node --test e2e/booking.test.cjs`.

- The customer reports a simulated cash payment. The chef rejects the first claim. The customer reloads and resubmits. The chef acknowledges receipt and the customer checks the receipt number. The test checks the stored order transitions and the customer receipt. No money moves. The customer uploads, replaces and removes a photo. The chef uploads a profile photo and QR image. Real Cloudinary storage, Razorpay, UPI and live email delivery are outside this test.

## Direct payment checks

Run `node --test e2e/booking.test.cjs` for API coverage of method availability, UPI rejection, QR retry, competing decisions, history access and receipts. Chef verification records manual acknowledgement. It does not query a bank. Each retry gets a fresh attempt identifier. The chef must review the current claim. Historical paid bookings do not receive backdated receipts.

## Booking rules

- The server uses the chef’s current menu prices plus ₹30 per guest per hour. The browser sends the selected duration in whole hours from 1 through 6 and the expected total. A stale quote requires a refresh.
- Shifts use India time. A pending request holds one opening until the earlier of five minutes or shift start. Customers can cancel pending requests. A rejection, cancellation or timeout releases the opening. Confirmed and completed orders count toward capacity.
- Booking requires MongoDB transactions. Atlas supports them and the tests launch a temporary single-node replica set.

## Chat and notifications

Run `node --test e2e/chat.test.cjs` from the repository root for private access, concurrent first sends, retry deduplication, multiple tabs, typing, unread counts, reconnect and global chat isolation. The booking tests count live order and payment events and check the queue after reconnect. The browser journey opens a conversation, checks an unread badge, exchanges messages, checks a receipt, forces a socket reconnect and reloads the history.

Chat is available to signed-in customers and chefs. Private conversations are limited to the two participants and global messages are shared with all signed-in users. The server stores messages in MongoDB. Live delivery uses a single API process. On reconnect the app refreshes saved conversations and the current order screen. Offline users can check outstanding payment claims in Orders. Past popups are not replayed.

## Isolation

The test uses separate random ports and rewrites the built-in localhost API address in memory for this run. The runner starts a fresh local MongoDB instance, a loopback-only backend and a static server for the built React app. It uses a random JWT secret and redirects outbound mail to an in-memory transport. The browser backend runs without loading development .env files and replaces Cloudinary with an in-memory adapter. The database and browser sessions are discarded when the run finishes. No signup details are written to the report.

## Profile API tests

Run `node --test profile.test.cjs` from this directory after installing backend and e2e dependencies. This starts a disposable single-node MongoDB replica set and simulates Cloudinary uploads and deletions. It does not need your local credentials. To check the live integration, use a disposable development account to upload, replace and remove a new photo, checking the saved profile and Cloudinary media library after each step.
