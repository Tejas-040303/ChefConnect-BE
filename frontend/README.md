# ChefConnect web client

Use Node 22.20 or newer. Run `npm ci` and `npm start` here. Open
`http://localhost:3000`. Vite uses a strict port so browser origin checks remain predictable.

For a deployed build set the public `VITE_API_ORIGIN` to your HTTPS API origin before running
`npm run build`. The WebSocket URL follows the API. Serve `build/` with SPA fallback to
`index.html`. Only public values belong in Vite settings.

Run `node e2e/check.mjs` from the repository root for automated checks. See [test setup](../e2e/README.md).
