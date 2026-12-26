# Phase 2.1 · ChefConnect design direction

The palette is implemented. Page layouts remain proposals for review.

## Start with the customer decision

The first screen should help someone decide who can cook for them, what it costs and when they can book. Use one strong food photograph and a clear headline, “Find a home chef near you.” Make “Explore chefs” the primary action and “Join as a chef” a secondary link. Keep sign-in easy to find.

## Visual direction

Use a warm ivory background, charcoal text, deep green primary buttons with white labels and restrained terracotta accents. Reserve serif type for editorial headings. Use a readable sans serif for prices, navigation, forms and tables. Replace decorative gradients and floating icons with photographs of actual dishes and the people preparing them.

## First design review

Compare desktop and phone layouts for the landing page and a chef listing. Show a chef’s name, cuisine, location, minimum order in rupees, rating with review count and a menu link. Show “New chef” when there are no reviews. Display availability only when supported by the schedule. Include an empty state that lets customers clear filters.

Chef screens should prioritize incoming orders and today's schedule. Admin screens should prioritize unresolved requests, with clear statuses and confirmation for sensitive actions.

## Acceptance checks

- Verify at 360 px and 1440 px, including long names, missing images and a busy menu.
- Check keyboard navigation, visible focus, text contrast, reduced motion and readable validation errors.
- Preserve existing routes, role boundaries and booking logic. Keep the 83 regression checks passing as screens change.

## Changing the palette

Edit only [frontend/theme.json](../frontend/theme.json). Use six-digit hex values. Restart Vite after editing the palette and rebuild deployed assets. Change primary for navigation and actions, accent for emphasis, canvas for the page background, surface for panels, ink for body text and on-brand for labels over brand colours.

Use Tailwind classes such as `bg-primary text-on-brand hover:bg-primary-hover` for new actions and `bg-surface text-ink border-line` for panels. Plain CSS can use `var(--cc-primary)`. Import the same JSON for charts and component libraries that need concrete colour values. The Tailwind configuration generates the legacy amber and orange scales from primary and accent. Artwork, photos and third-party widget defaults have their own colours.

From the repository root, run `node --test e2e/theme.test.cjs` for a quick contrast check. These checks also run in `node e2e/check.mjs`. Check actual screens for text over photos, transparent layers and gradients.

## Phase 2.3 public pages

[Desktop homepage](screens/home-desktop.webp) · [Mobile homepage](screens/home-mobile.webp)

The public pages use an ivory canvas, dark green headings and terracotta accents. The food photographs are AI-generated examples and do not represent a specific chef’s menu. The homepage offers Indian, Italian and Chinese shortcuts plus access to all chefs. Choosing a cuisine carries it into customer discovery through login or signup. Chef profiles remain behind authentication.

The About page retains the project team, the membership page identifies Silver and Gold as previews, and the Contact page submits enquiries to support. Platform reviews are separate from reviews of completed bookings. The public reviews endpoint omits email addresses.

## Phase 2.4 account screens

[Desktop sign in](screens/login-desktop.webp) · [Mobile chef signup](screens/signup-mobile.webp)

The six account routes share a responsive form and use the colours in `frontend/theme.json`. Desktop screens feature an AI-generated kitchen photograph. Small screens keep the form in view by omitting the photograph. Admin setup remains a direct route for first-time registration.

Run `node e2e/check.mjs` from the repository root. The browser journey uses temporary accounts and simulated mail to reset the customer password by code and the chef password by link. Each signs in with a newly generated password. Admin registration also runs through the browser. Live email delivery needs a separate check.

## Phase 2.5 customer experience

[Desktop home](screens/customer-desktop.webp) · [Tablet home](screens/customer-tablet.webp) · [Mobile home](screens/customer-mobile.webp)

Customers can open bookings or browse by cuisine from Home. Find chefs searches names, cuisines and locations. The budget filters by the chef’s minimum order. Recommendations appear first among matching verified chefs. Filters stay in the URL when returning from a chef profile.

Phase 2.5.3 keeps Home, Chefs, Teams, Bookings, History, Chat and Profile in a fixed bottom bar at every screen width. Desktop headers show Settings and Logout directly. At 1088px and below, the header menu contains those two actions. Admin login is available from the public login form. First-time admin setup remains at `/admin-signup` and closes once an admin exists.

The customer header stays visible while browsing. Chefs opens the single-chef directory at `/customer/dashboard`. [Teams](screens/customer-teams.webp) opens the collaboration preview at `/customer/collaborations`. Group booking is still unavailable.

Community chat fills the space between the navigation bars. The message history scrolls independently, and New Conversation opens the contact picker in a dialog.

## Phase 2.6 chef workspace

[Desktop](screens/chef-desktop.webp) · [Tablet](screens/chef-tablet.webp) · [Mobile](screens/chef-mobile.webp)

The previews use sample orders and shifts. Home shows up to three pending requests, soonest expiry first. Requests shows the entire queue. Today’s hours use India Standard Time and show the configured order limit per shift. Manage availability and Manage menu open the corresponding profile editor.

Chef navigation uses the original collapsible left sidebar. At 960px and below it opens in icon mode. Use the top arrow to show labels. Dashboard lists incoming requests, Order includes payment verification, and Community opens chat. Logout stays at the bottom of the sidebar.

## Phase 2.7 admin overview

The [desktop](screens/admin-desktop.webp) and [mobile](screens/admin-mobile.webp) previews use sample counts. Six links open the relevant management pages. Unanswered messages opens the Messages tab directly. Awaiting verification shows only active chefs waiting for verification. The other links open the default lists. Refresh counts keeps the last successful values visible with a warning if the request fails.

## Phase 2.7.2 management pages

User management, orders, expenses, training, enquiries and complaints share table styles. At 760px and below each record becomes a labelled card with its actions below the details. Compare the [desktop table](screens/admin-users.webp) and [mobile cards](screens/admin-users-mobile.webp) using sample accounts.

On Track User, clear **Awaiting verification** to return to all users. Search applies within the selected list.

Platform activity counts all orders currently marked Completed, regardless of payment. ChefConnect does not independently verify delivery. Customer satisfaction is the share of all order reviews with four or five stars, rounded to a whole percent. Unrated orders are excluded. No ratings yet means there are no reviews, while 0% means none qualified.

## Phase 2.8 keyboard navigation and responsive checks

Press Tab on a freshly loaded page and Enter on **Skip to main content** to bypass navigation. The next Tab reaches the first interactive element after the start of the main region. System reduced-motion preferences apply to transitions, animations and chat scrolling.

Run `node e2e/check.mjs` to include these checks in `e2e/reports/latest.txt`. Chromium checks the public home, About, Premium, Contact, login, signup, admin login, password recovery and the three signed-in home screens. Each is checked for horizontal page overflow at 320, 820 and 1366 CSS pixels, keyboard access to main and missing image alt attributes. Public and account screens also check primary headings with reduced motion enabled.

These checks do not judge the quality of image descriptions or replace screen reader and physical device testing.

## Phase 2.9 loading and performance

The public homepage loads immediately. React loads workspace and secondary page modules on demand. Deploy the HTML and hashed assets together, and retain the previous assets while existing tabs finish their sessions. A failed chunk load offers a page reload.

The regression report estimates compressed JavaScript size by gzipping the entry and module preloads referenced by the built HTML, then all emitted JavaScript files. These totals exclude CSS and images. The browser journey prints per-route script counts, decoded size and elapsed time until the main landmark appears. These local timings are not production Core Web Vitals.

## Phase 2.10 merge review

- Compare the feature branch against current main and run `node e2e/check.mjs` from the repository root. Check that the journey reaches chat history after the payment and review steps.
- Run npm audit in backend, frontend and e2e. Keep local reset scripts, credentials and generated reports out of the diff.
- Deploy the API and frontend together for the new operations counts. Confirm the new frontend gets the completed order count and ratings from the same API environment.
- Before a live release, check real mail, image storage, payment confirmation, physical devices and screen readers separately. See [remaining deployment checks](../SECURITY-REVIEW.md).
