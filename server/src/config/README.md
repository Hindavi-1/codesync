# config/
Expected files:
- `env.js`       – reads `process.env` once, exports a frozen `env` object. (DONE)
- `db.js`        – `connectDB()` for Mongoose. (DONE)
- `constants.js` – shared constants: roles, role ranking, Y.Text key. (DONE)

TODO: validate env with `zod` and fail fast on missing JWT_SECRET in production.
