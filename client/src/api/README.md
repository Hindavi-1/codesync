# api/
- `client.js`    – fetch wrapper + `apiStream` SSE helper, JWT header (via `bearer` subprotocol on WS), central 401 auto-logout (DONE)
- `endpoints.js` – named functions: auth, rooms (incl. members), versions, AI (`explain` for explain/refactor/comment/complete, `explainStream`) (DONE)
