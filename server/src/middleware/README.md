# middleware/
- `auth.js`         – `requireAuth`: validates Bearer JWT, sets `req.userId` (DONE)
- `roomAccess.js`   – `requireRoomRole(min)`: loads room, sets `req.room` + `req.role` (DONE)
- `validate.js`     – `validate(schema, source)`: zod request validation -> 400 JSON (DONE)
- `errorHandler.js` – central error -> JSON (DONE)
