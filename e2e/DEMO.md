# Explore ChefConnect with synthetic data

From the repository root on Node 22.20 or newer, run the following command.

```powershell
node e2e/demo.mjs
```

For a fresh checkout, run `npm ci --prefix backend`, `npm ci --prefix frontend` and `npm ci --prefix e2e` first. The first run downloads a MongoDB binary. The launcher creates a temporary local replica set, hashes the demo passwords, starts the API, builds the frontend in a temporary directory and prints the login links. Use those links even if your usual development server is already running.

Choose a dedicated demo password. The launcher checks the test_pwd environment variable, then test_pwd in backend/.env, then prompts privately. Use at least eight characters and at most 72 bytes without leading or trailing spaces. Quote values containing # in .env. Never use a real account password. The automatic check uses a random password.

| Sign in | Example | Try this |
| --- | --- | --- |
| Customer at /login | customer01@example.test | Bookings, receipts, chat and several order states |
| Customer at /login | customer45@example.test | New customer without favourites, history or cuisine preferences |
| Chef at /login | chef01@example.test | Incoming request, chat, paid history and reviews |
| Chef at /login | chef13@example.test | Available chef with no ratings |
| Chef at /login | chef14@example.test | Verified but unavailable |
| Chef at /login | chef15@example.test | Awaiting verification |
| Admin at /admin-login | admin@example.test | Verification, enquiries, complaints, expenses and training |

All 45 customer and 15 chef emails use two-digit numbering starting at 01. Select the matching role on the login form. Use separate browser profiles for simultaneous roles. The initial pending request expires about five minutes after generation. Create another from a customer account if needed.

## Explore the marketplace

1. As customer01, open Chefs → Filters. Use the visit date printed by the launcher, 09:00 IST, two guests and two hours. Leave other filters clear.
2. Check the next groups to see 13 eligible chefs. Try other saved cuisine preferences. The demo enables travel, identity, capacity, discovery, ranking and balancing in its own process.
3. Choose a chef and book a dish. Sign in as that chef in another browser session to respond. All cash claims and receipts are simulated.
4. Open the admin overview. The initial dataset has 45 dishes, 60 saved entrances, 90 orders including 84 paid completions, 51 linked reviews, 12 private chats and a community conversation. There are six records each for training, expenses, enquiries, complaints, messages and platform feedback.

The fictional Pune addresses and illustrative coordinates are for this dataset only. Travel uses a fixed simulated road response. Mail and image storage are simulated. No live payment service, Atlas connection or real identity evidence is used. Profiles use the default image placeholders. The pending, confirmed and completed records are synthetic snapshots.

**Stop with Ctrl+C.** The database and temporary build are disposable. Restart for a fresh dataset. No database reset command or change to your normal app configuration is needed.

## Verify without opening a browser

```powershell
node e2e/demo.mjs --check
```

This generates an independent database, logs in through all three APIs, checks the discovery pages and verifies linked data. The same check runs in `node e2e/check.mjs`.
