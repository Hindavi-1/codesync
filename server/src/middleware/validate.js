// validate(schema, source = 'body'): parse req[source] with a zod schema.
//  - success: body is replaced by the parsed (trimmed / defaulted / unknown-keys-stripped) value
//  - failure: 400 { error: 'email: Invalid email', details: [{ path, message }] }
export const validate = (schema, source = 'body') => (req, res, next) => {
  const result = schema.safeParse(req[source] ?? {});
  if (!result.success) {
    const details = result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    const first = details[0];
    return res.status(400).json({ error: first.path ? `${first.path}: ${first.message}` : first.message, details });
  }
  if (source === 'body') req.body = result.data;
  next();
};
