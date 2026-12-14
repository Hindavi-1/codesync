# controllers/
Request handlers (logic per endpoint).
- `auth.controller.js`     – register, login, me (DONE)
- `rooms.controller.js`    – list/create/get/delete room, join by link, share link, list/update/remove members (DONE)
- `versions.controller.js` – list/create/preview/restore snapshots (DONE)
- `ai.controller.js`       – "Explain this code" via LLM with SSE streaming + JSON fallback (DONE)

Remaining idea: pagination for rooms/versions.
