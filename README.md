# ChefConnect

A MERN platform that connects home chefs with the customers who order from them — chef onboarding and training, dish catalogues, order tracking, payments, reviews, and an admin back office to run all of it.

The repository holds three parts: the Express/MongoDB **backend**, the **frontend** client, and `rmodel`, the recommendation model behind chef suggestions.

---

See the [roadmap and phase status](ROADMAP.md).

Run `node e2e/demo.mjs` for a [local demo with synthetic accounts and orders](e2e/DEMO.md).
For persistent fixtures in your existing development dashboard, see [the one-time dev import](e2e/DEMO.md#keep-sample-data-in-the-normal-development-app).

## Run all checks

With dependencies installed, run `node e2e/check.mjs` from the project root. Open `e2e/reports/latest.html` or share `e2e/reports/latest.txt`. See [setup and test coverage](e2e/README.md).

## Roles

| Role | What they can do |
| :--- | :--- |
| **Customer** | Browse chefs and dishes, place and track orders, pay, review, manage profile |
| **Chef** | Maintain profile and dishes, receive and manage orders, request training |
| **Admin** | Track users and orders, manage expenses, complaints, queries and training requests |

The separation is visible in the controller layout — `controllers/Customer`, `controllers/Chef`, `controllers/Admin`, with shared logic in `controllers/Comman`.

## Stack

| Layer | Technology |
| :--- | :--- |
| Server | Express 4 · Node.js |
| Database | MongoDB · Mongoose 9 |
| Auth | JWT · bcrypt |
| Realtime | WebSocket |
| Payments | Direct payment with chef confirmation |
| Media | Multer → Cloudinary |
| Mail | Nodemailer |
| Validation | express-validator |

## Run it

Use Node 22.20 or newer. Keep an existing backend/.env. For a new setup, copy backend/.env.example to backend/.env, configure MongoDB and generate a private JWT secret. Booking transactions need a replica set.

```powershell
npm ci --prefix backend
npm ci --prefix frontend
npm ci --prefix e2e
npm start --prefix backend
```

In another terminal run `npm start --prefix frontend`. See [frontend settings](frontend/README.md) and the [security review](SECURITY-REVIEW.md).

## Configuration

Keep database, SMTP and Cloudinary credentials in backend/.env or the deployment secret store.

| Service | Used by | Configured in |
| :--- | :--- | :--- |
| MongoDB | every model | `backend/config/db.js` |
| Cloudinary | upload middleware | `backend/cloudinary.js` |
| SMTP | mail helpers | `backend/controllers` |

## API surface

| Area | Controllers |
| :--- | :--- |
| Auth | `Comman/authController` |
| Customer | chef discovery, dish browsing, orders, payment, reviews, profile, settings, recommendations |
| Chef | profile, dishes, incoming orders, side orders, training |
| Admin | users, orders, expense sheet, complaints, queries, training requests |
| Chat | `chatController` over WebSocket |

## Layout

```
backend/
  app.js                  Express entry point
  config/                 database and payment configuration
  controllers/            Admin · Chef · Comman · Customer
  middleware/             auth, upload, validation
  models/                 Mongoose schemas
  data/                   seed JSON
frontend/                 client application
rmodel/                   recommendation notebook
```

### Admin access

Existing admins can sign in at `/admin-login` with their current email and password. Each login replaces the previous session and clears that account’s legacy signup key from MongoDB. Sessions expire after one hour. Logout invalidates the session on the server.

For a fresh database only, set a randomly generated `ADMIN_PASSKEY` of at least 32 characters in `backend/.env`, restart the API and visit `/admin-signup`. Remove the key and restart after registration. Registration closes once any admin exists. Never commit the key.

Use `http://localhost:3000` locally. Set `FRONTEND_URL` to the exact frontend origin if it differs. Production requires HTTPS, a same-site API, and the public `VITE_API_ORIGIN` at build time. The failed sign-in and signup limit is shared per IP within one server process. Configure trusted proxies and a shared rate-limit store before scaling to multiple instances.

All admin API calls require the `X-Admin-Request: 1` header. Management routes also require the HttpOnly session cookie. Public contact submissions use `POST /contact/queries`.

Run `node --test e2e/admin.test.cjs` from the repository root after installing backend and e2e dependencies. This test starts a disposable MongoDB instance and may download its binary on first use.

### Customer and chef access

Set a strong random `JWT_SECRET` in `backend/.env`. Existing customers and chefs must sign in again after this update. Each account has one active 24-hour bearer session. The browser keeps the JWT in per-tab session storage, so same-origin JavaScript can read it. Use HTTPS and WSS in deployment. Session hashes are stored in MongoDB. Sign-in replaces the previous session. Logout, password changes, recovery and account deletion revoke access.

The server checks the account's active status and role on protected HTTP requests and WebSocket authentication. Unverified chefs can sign in to finish their profile. Customers submit payment for confirmation. The assigned chef acknowledges receipt. This does not verify settlement with a payment provider.

Recovery requires `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_SECURE`, `EMAIL_USER`, `EMAIL_PASS`, `EMAIL_FROM` and the correct `FRONTEND_URL`. The emailed link and OTP share a ten-minute deadline. A successful OTP exchange replaces the original link with a one-time reset token. Five incorrect codes disable OTP verification for that request. API rate limits are per server process.

Run `node --test e2e/auth.test.cjs e2e/admin.test.cjs` from the repository root with backend and e2e dependencies installed. The tests use temporary databases and simulated email. See [browser tests](e2e/README.md) for the customer, chef and admin journey.

### Profiles and menus

Both chef forms save the signed-in chef's profile. The customer form can submit edits and a photo together. Optional phone numbers accept ten digits or a blank value. Addresses allow 300 characters. Customers can choose up to three distinct cuisines. Working days require at least one non-overlapping slot with a positive whole order capacity. A dish needs a name, positive price and matching category and subcategory.

When supplied, the dishes list replaces the current menu. Omitted dishes remain available to historical orders. Atlas and replica sets commit menu and profile edits together. Standalone MongoDB validates the whole submission before writing but cannot roll back multiple documents after a database failure.

Use JPEG or PNG files up to 5 MB each. For new uploads the server records Cloudinary public IDs privately. After a successful replacement or removal, it requests deletion of the previous managed asset. Invalid submissions discard new uploads. Legacy URLs without a recorded public ID are left in Cloudinary to avoid deleting shared assets. Check backend warnings for failed deletion requests. Uploads with uncertain database write outcomes require manual reconciliation.
