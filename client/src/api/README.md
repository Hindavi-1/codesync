# api/
Expected: one module per backend area, all built on `client.js`.
- `client.js` – fetch wrapper adding the JWT, throwing on non-2xx (DONE)
- `endpoints.js` – named functions: auth, rooms, versions, explain (DONE)
TODO: handle 401 globally (auto-logout), add request cancellation.
