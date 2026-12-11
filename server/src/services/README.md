# services/
Business logic independent of HTTP.
Expected files:
- `persistence.service.js` – buffer Yjs updates, flush to MongoDB, load into Y.Doc, compact (DONE)

TODO (TRAE):
- `ai.service.js` – move the LLM call out of the controller; add streaming.
- Auto-snapshot job: every N minutes of activity, create a Version automatically.
