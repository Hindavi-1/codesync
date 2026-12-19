import { verifyToken } from '../utils/jwt.js';
import { User } from '../models/User.js';

// Async because it checks the token version against the DB, so a logout (which bumps it) revokes
// every token the user already holds. Errors go to next() so a DB outage is a 500, not a 401.
export async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Missing token' });

  let payload;
  try {
    payload = verifyToken(token);
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }

  try {
    const user = await User.findById(payload.sub).select('tokenVersion').lean();
    if (!user || (user.tokenVersion || 0) !== (payload.tv || 0))
      return res.status(401).json({ error: 'Invalid or expired token' });
  } catch (err) {
    return next(err);
  }

  req.userId = payload.sub;
  next();
}
