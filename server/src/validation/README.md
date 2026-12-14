# validation/
zod schemas for request bodies and params (`schemas.js`). They are applied in the route files with
`validate(schema)` from `middleware/validate.js`; invalid input gets `400 { error, details }`.

When you add an endpoint that takes input, add a schema here and put `validate(...)` before the handler.
