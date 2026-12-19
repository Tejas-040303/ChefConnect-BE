# ChefConnect two-person checkout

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

The left Chromium window plays the customer and the right plays the chef. Window placement depends on the desktop. The terminal lists each action. For unattended testing run `npm test -- --headless --generated`. A nonzero exit indicates failure. Open `last-run.html` for the role, result and duration of each step. `last-run.json` provides the same data for scripts. Both files are replaced on every run.

## What counts as a pass

- Both people sign up, try the other role’s dashboard, verify the redirect, log out, check that signed-out access is blocked and log in again.
- The customer saves contact data and changes the address. The chef creates a Monday schedule and paneer dish, edits the bio, saves a second edit with zero experience and a new dish price, then reloads. Signup creates the base profile documents.
- Both chef forms reject a negative dish price and overlapping Monday shifts. The dashboard also checks reversed hours, zero capacity, server-side validation recovery and availability after a reload.
- The test approves its own chef in temporary MongoDB. Admin login and review are outside this test.
- The customer finds that chef, chooses the dish and a future Monday slot and submits a booking. The chef accepts and completes the same order.
- The customer reports a simulated cash payment. The chef acknowledges receipt. The test checks the stored order transitions and the customer receipt. No money moves. Razorpay, UPI, email delivery and file uploads are outside this test.

## Isolation

The test uses separate random ports and rewrites the built-in localhost API address in memory for this run. The runner starts a fresh local MongoDB instance, a loopback-only backend and a static server for the built React app. It uses a random JWT secret and redirects outbound mail to an in-memory transport. The backend runs without loading development .env files. The database and browser sessions are discarded when the run finishes. No signup details are written to the report.

## Profile API tests

Run `node --test profile.test.cjs` from this directory after installing backend and e2e dependencies. This starts a disposable single-node MongoDB replica set and simulates Cloudinary uploads and deletions. It does not need your local credentials. To check the live integration, use a disposable development account to upload, replace and remove a new photo, checking the saved profile and Cloudinary media library after each step.
