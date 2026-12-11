# controllers/
Request handlers (logic per endpoint). Expected files:
- `auth.controller.js`     – register, login, me (DONE)
- `rooms.controller.js`    – list/create/get/delete room, join by link, members, share link (DONE; member update is a TODO)
- `versions.controller.js` – list/create/preview/restore snapshots (DONE)
- `ai.controller.js`       – "Explain this code" via LLM (DONE, non-streaming)

TODO (TRAE): input validation (zod), pagination for rooms/versions, streaming AI response (SSE).
