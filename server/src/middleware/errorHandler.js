// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  console.error('[error]', err);
  res.status(err.status || 500).json({ error: err.message || 'Server error' });
}

// Wrap async route handlers so rejections reach errorHandler.
export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
