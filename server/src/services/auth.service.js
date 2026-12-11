import bcrypt from 'bcryptjs';
import { User } from '../models/User.js';
import { HttpError } from '../utils/httpError.js';
import { signToken } from '../middleware/auth.js';

const publicUser = (u) => ({ id: String(u._id), email: u.email, name: u.name });

export async function register({ email, name, password }) {
  if (!email || !name || !password || password.length < 8) {
    throw new HttpError(400, 'email, name and a password of 8+ characters are required');
  }
  if (await User.exists({ email: email.toLowerCase() })) throw new HttpError(409, 'Email already registered');
  const passwordHash = await bcrypt.hash(password, 12);
  const user = await User.create({ email, name, passwordHash });
  return { user: publicUser(user), token: signToken(user) };
}

export async function login({ email, password }) {
  const user = await User.findOne({ email: (email || '').toLowerCase() });
  // Same message for both failures so attackers can't probe which emails exist.
  if (!user || !(await bcrypt.compare(password || '', user.passwordHash))) {
    throw new HttpError(401, 'Invalid email or password');
  }
  return { user: publicUser(user), token: signToken(user) };
}

export async function getMe(userId) {
  const user = await User.findById(userId);
  if (!user) throw new HttpError(401, 'User no longer exists');
  return publicUser(user);
}
