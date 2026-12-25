# Phase 1.9 security review

The baseline was commit `293b214`. The npm audit counts below include development and transitive packages. They describe a snapshot of the stabilization branch. Advisory counts change over time and differ from GitHub's default branch.

| npm project | Before | After | Change |
| --- | ---: | ---: | --- |
| backend | 0 | 0 | Removed unused Razorpay client and configuration |
| frontend | 51 | 0 | Replaced Create React App with Vite and removed unused packages and checkout script |
| e2e | 0 | 0 | Kept the existing test dependencies |

The frontend baseline included 1 critical, 21 high, 19 moderate and 10 low findings. The critical websocket-driver dependency came through the development server. A finding in a build dependency does not by itself establish exposure in the deployed client.

Run the following from the repository root when updating lockfiles.

```powershell
npm audit --prefix backend
npm audit --prefix frontend
npm audit --prefix e2e
node e2e/check.mjs
```

## Deployment checks and remaining risks

- Customer and chef JWTs now use sessionStorage. A refresh in the same tab preserves login. A fresh tab may require sign-in. A session change signals other signed-in tabs to clear their local session. Use explicit logout to revoke server access. Closing a tab alone does not revoke the server token. Same-origin scripts can still read these credentials. An HttpOnly cookie migration would also require CSRF controls and a WebSocket authentication change.
- Admin cookies remain HttpOnly and SameSite Strict with Secure in production. Serve the frontend and API over HTTPS on the same site. Set NODE_ENV to production, FRONTEND_URL to the exact web origin, and VITE_API_ORIGIN to the API origin before building. Public Vite settings are visible to everyone.
- Use a unique random JWT_SECRET generated from at least 32 bytes. Startup checks presence and production length, which cannot establish entropy. Rotation invalidates existing bearer tokens. Keep server credentials outside version control.
- Browser requests and WebSocket handshakes check the configured origin. Clients without Origin still need normal authorization. WebSocket messages are capped at 64 KiB. Enforce TLS, shared rate limits and appropriate proxy settings before multi-instance deployment.
- Recheck the separate, unpinned Python notebook environment in rmodel before running or deploying it. The npm audit does not cover Python, server infrastructure, historical credentials or external service configurations.
- The regression suite simulates mail, uploads and payment confirmation. Verify live integrations separately before launch. The frontend bundle also needs performance work.
