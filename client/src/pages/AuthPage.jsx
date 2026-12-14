import { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';

const FEATURES = [
  { icon: '⚡', title: 'Real-time collaboration', text: 'Edit the same file together with live cursors and presence.' },
  { icon: '🕓', title: 'Version history', text: 'Save snapshots and restore any point in time in one click.' },
  { icon: '✨', title: 'AI code explainer', text: 'Select code and get a plain-English explanation instantly.' },
];

const MailIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="4" width="20" height="16" rx="2" /><path d="m22 7-10 6L2 7" /></svg>
);
const UserIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" /></svg>
);
const LockIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="11" width="18" height="10" rx="2" /><path d="M7 11V7a5 5 0 0 1 10 0v4" /></svg>
);

export default function AuthPage() {
  const { login, register } = useAuth();
  const nav = useNavigate();
  const location = useLocation();
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const isLogin = mode === 'login';
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const switchMode = (next) => { setMode(next); setError(''); };

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await (isLogin ? login(form) : register(form));
      nav(location.state?.from || '/', { replace: true });
    } catch (err) {
      setError(err.message || 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-screen">
      <section className="auth-hero">
        <div className="brand">
          <div className="brand-logo">C</div>
          <span className="brand-name">CodeSync</span>
        </div>
        <h1>Code together, <span className="gradient-text">in real time.</span></h1>
        <p className="auth-tagline">A collaborative editor with live cursors, version history and an AI assistant — built for pair programming and interviews.</p>
        <ul className="auth-features">
          {FEATURES.map((f) => (
            <li key={f.title}>
              <span className="feature-icon">{f.icon}</span>
              <span>
                <strong>{f.title}</strong>
                <span>{f.text}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="auth-panel">
        <form className="card auth-card" onSubmit={submit}>
          <div className="segmented" role="tablist" aria-label="Authentication mode">
            <button type="button" className={isLogin ? 'active' : ''} onClick={() => switchMode('login')}>Sign in</button>
            <button type="button" className={!isLogin ? 'active' : ''} onClick={() => switchMode('register')}>Create account</button>
          </div>

          <div>
            <h2>{isLogin ? 'Welcome back' : 'Get started'}</h2>
            <p className="sub">{isLogin ? 'Sign in to open your collaborative rooms.' : 'Create your account in seconds.'}</p>
          </div>

          {!isLogin && (
            <div className="field">
              <label htmlFor="name">Full name</label>
              <div className="input-wrap">
                <span className="field-icon"><UserIcon /></span>
                <input id="name" placeholder="Ada Lovelace" value={form.name} onChange={set('name')} required maxLength={80} />
              </div>
            </div>
          )}

          <div className="field">
            <label htmlFor="email">Email</label>
            <div className="input-wrap">
              <span className="field-icon"><MailIcon /></span>
              <input id="email" type="email" placeholder="you@example.com" value={form.email} onChange={set('email')} required autoComplete="email" />
            </div>
          </div>

          <div className="field">
            <label htmlFor="password">Password</label>
            <div className="input-wrap">
              <span className="field-icon"><LockIcon /></span>
              <input
                id="password"
                type={showPw ? 'text' : 'password'}
                placeholder={isLogin ? 'Your password' : 'At least 6 characters'}
                value={form.password}
                onChange={set('password')}
                required
                minLength={6}
                autoComplete={isLogin ? 'current-password' : 'new-password'}
              />
              <button type="button" className="pw-toggle" onClick={() => setShowPw((v) => !v)}>{showPw ? 'Hide' : 'Show'}</button>
            </div>
          </div>

          {error && (
            <div className="alert alert-error" role="alert">
              <span>⚠️</span>
              <span>{error}</span>
            </div>
          )}

          <button type="submit" className="btn-block primary" disabled={busy}>
            {busy && <span className="spinner" />}
            {busy ? 'Please wait…' : isLogin ? 'Sign in' : 'Create account'}
          </button>

          <p className="auth-foot">
            {isLogin ? "Don't have an account? " : 'Already have an account? '}
            <button type="button" className="link" onClick={() => switchMode(isLogin ? 'register' : 'login')}>
              {isLogin ? 'Sign up' : 'Sign in'}
            </button>
          </p>
        </form>
      </section>
    </div>
  );
}
