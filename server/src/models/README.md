# models/
Mongoose schemas. Expected files:
- `User.js`      – email, name, passwordHash
- `Room.js`      – title, language, owner, members[{user, role}], shareToken, shareRole; `getRole(userId)`
- `DocUpdate.js` – append-only binary Yjs updates per room (compacted periodically)
- `Version.js`   – named snapshots (binary Yjs state) per room

TODO: add indexes as queries grow; add `lastOpenedAt` on Room for dashboard sorting.
