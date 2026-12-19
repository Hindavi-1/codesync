import bcrypt from 'bcryptjs';
import { User } from '../models/User.js';
import { signToken } from '../utils/jwt.js';

const publicUser = (u) => ({ id: u._id, email: u.email, name: u.name });

export async function register(req, res) {
  const { email, name, password } = req.body || {};
  if (!email || !name || !password || password.length < 6)
    return res.status(400).json({ error: 'email, name and password (min 6 chars) required' });
  if (await User.findOne({ email: email.toLowerCase() }))
    return res.status(409).json({ error: 'Email already registered' });

  const user = await User.create({ email, name, passwordHash: await bcrypt.hash(password, 10) });
  res.status(201).json({ token: signToken(user._id, user.tokenVersion), user: publicUser(user) });
}

export async function login(req, res) {
  const { email, password } = req.body || {};
  const user = await User.findOne({ email: String(email || '').toLowerCase() });
  if (!user || !(await bcrypt.compare(password || '', user.passwordHash)))
    return res.status(401).json({ error: 'Invalid credentials' });
  res.json({ token: signToken(user._id, user.tokenVersion), user: publicUser(user) });
}

export async function me(req, res) {
  const user = await User.findById(req.userId);
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json({ user: publicUser(user) });
}

// Revoke every token issued for this user by bumping their token version.
export async function logout(req, res) {
  await User.updateOne({ _id: req.userId }, { $inc: { tokenVersion: 1 } });
  res.status(204).end();
}
