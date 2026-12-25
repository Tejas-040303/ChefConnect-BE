# ChefConnect roadmap

Continue in the existing repository. Keep Phase 1 on `feature/phase1-stabilization` until a separate merge decision. Work through one module at a time and extend regression coverage with each change.

## Recovery and stabilization

| Step | Scope | Status |
| --- | --- | --- |
| 0 | Restore the development environment, Atlas, Cloudinary and local builds | Complete for development |
| 1.1 | Admin authentication and authorization | Complete |
| 1.2 | Customer and chef authentication, sessions and role boundaries | Complete |
| 1.3 | Profiles, image management, menus and schedules | Complete |
| 1.4 | Prices, capacity, cancellations, expiry and order transitions | Complete |
| 1.5 | Direct payment claims, chef decisions, retries and receipts | Complete for manual verification |
| 1.6 | One review per completed, paid booking, ownership, ratings and dashboard consistency | Complete · 66 of 66 checks passed on Windows at `6c67335` |

Run `node e2e/check.mjs` from the repository root and share `e2e/reports/latest.txt`. A passing report covers the automated cases with temporary MongoDB and simulated external services. It cannot certify live delivery, uploads or bank settlement.

## Next modules

| Step | Work | Completion check |
| --- | --- | --- |
| 1.7 | Chat and order notifications | Complete · 76 of 76 checks passed on Windows at `3e6a4d6`. |
| 1.8 | Admin operations, complaints, enquiries, training and expenses | Complete · 83 of 83 checks passed on Windows at `52d2cc0`. Covers account suspension, order filters, support delivery, training transitions, approved expenses and dashboard counts. |
| 1.9 | Dependencies, configuration and security review | Complete · 83 of 83 checks passed on Windows at `52d2cc0`. See [audit scope and remaining risks](SECURITY-REVIEW.md). |
| 2 | Full frontend redesign | Agree on a visual direction, then rebuild customer, chef and admin screens incrementally. Verify mobile layouts, keyboard use and error states. |
| 3 | Discovery and recommendations | Check search, filters, availability and the recommendation model against real use cases. Keep useful results for new users and model outages. |
| 4 | Live integrations and staging | Verify Cloudinary and email with dedicated accounts. Decide whether to retain direct settlement or add a gateway before testing any gateway integration. |
| 5 | Release testing | Expand browser coverage, exercise concurrency and performance, test accessibility and complete a staging acceptance run. |
| 6 | Deployment and operations | Verify backups and restore, monitoring, HTTPS, secrets and rollback. Release after explicit approval. |

## Phase 1.6 decisions

A customer can submit one whole-star rating from 1 to 5 per completed booking after the chef confirms payment. A comment is optional and limited to 1,000 characters. Customers can review from payment or return through order history. Signed-in customers see the author's display name, profile image, rating, comment and date. The chef's average is rounded to one decimal from the underlying ratings. General site testimonials are separate.

No historical reviews are rewritten. Check for legacy inconsistencies before release.
