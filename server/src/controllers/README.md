# controllers/
Request handlers (logic per endpoint).
- `auth.controller.js`     – register, login, me (DONE)
- `rooms.controller.js`    – list/create/get/delete room, join by link, share link, list/update/remove members (DONE)
- `versions.controller.js` – list/create/preview/restore snapshots (DONE)
- `ai.controller.js`       – LLM tasks: explain (SSE streaming + JSON fallback), refactor (whole-file context, scoped rewrite), comment, complete (DONE)

Remaining idea: pagination for rooms/versions.
