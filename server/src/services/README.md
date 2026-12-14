# services/
Business logic independent of HTTP.
- `persistence.service.js` – buffer Yjs updates, flush to MongoDB, load into Y.Doc, compact (DONE)
- `snapshot.service.js`    – periodic auto-snapshots (`kind: 'auto'`) for active changed rooms, bounded per room (DONE)
