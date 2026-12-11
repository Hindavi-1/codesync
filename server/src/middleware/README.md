# middleware/
Expected files:
- `auth.js`       – `requireAuth`: validates Bearer JWT, sets `req.userId` (DONE)
- `roomAccess.js` – `requireRoomRole(min)`: loads room, sets `req.room` + `req.role` (DONE)
- `errorHandler.js` – central error -> JSON (DONE)

TODO: request validation middleware (zod) for body schemas.
