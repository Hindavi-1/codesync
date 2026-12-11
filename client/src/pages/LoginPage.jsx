import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

export default function LoginPage() {
  const { user, login, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');

  if (user) return <Navigate to={location.state?.from || '/'} replace />;

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  async function submit(e) {
    e.preventDefault();
    setError('');
    try {
      await (mode === 'login' ? login({ email: form.email, password: form.password }) : register(form));
      navigate(location.state?.from || '/', { replace: true });
    } catch (err) { setError(err.message); }
  }

  return (
    <main className="auth">
      <h1>Pairwise</h1>
      <p className="muted">Write code together, in the same file, at the same time.</p>
      <form onSubmit={submit} className="stack">
        {mode === 'register' && <input placeholder="Display name" value={form.name} onChange={set('name')} required />}
        <input type="email" placeholder="Email" value={form.email} onChange={set('email')} required />
        <input type="password" placeholder="Password (8+ characters)" value={form.password} onChange={set('password')} required minLength={8} />
        {error && <p className="error">{error}</p>}
        <button className="btn primary">{mode === 'login' ? 'Sign in' : 'Create account'}</button>
      </form>
      <button className="link" onClick={() => setMode(mode === 'login' ? 'register' : 'login')}>
        {mode === 'login' ? 'New here? Create an account' : 'Have an account? Sign in'}
      </button>
    </main>
  );
}
