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
