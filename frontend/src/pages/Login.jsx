import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Login() {
  const { login, authError, loading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  function validate() {
    const next = {};
    const email = form.email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) next.email = 'Enter a valid email address.';
    if (!form.password) next.password = 'Enter your password.';
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setMessage('');
    if (!validate()) return;
    setSubmitting(true);
    try {
      await login({ email: form.email.trim(), password: form.password });
      navigate(location.state?.from || '/', { replace: true });
    } catch (error) {
      setErrors(error.fieldErrors || {});
      setMessage(error.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="login-title">
        <p className="eyebrow">Welcome back</p>
        <h1 id="login-title">Log in to FreshBasket</h1>
        <p className="auth-intro">Sign in to continue shopping with us.</p>
        {authError && <p className="auth-notice" role="status">Account service is temporarily unavailable. Please try again shortly.</p>}
        {message && <p className="auth-error" role="alert">{message}</p>}
        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          <label className="form-field" htmlFor="login-email">Email address
            <input id="login-email" name="email" type="email" autoComplete="email" inputMode="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? 'login-email-error' : undefined} />
            {errors.email && <span className="field-error" id="login-email-error">{errors.email}</span>}
          </label>
          <div className="form-field">
            <label htmlFor="login-password">Password</label>
            <span className="password-input-wrap"><input id="login-password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} aria-invalid={Boolean(errors.password)} aria-describedby={errors.password ? 'login-password-error' : undefined} /><button className="password-toggle" type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}>{showPassword ? 'Hide' : 'Show'}</button></span>
            {errors.password && <span className="field-error" id="login-password-error">{errors.password}</span>}
          </div>
          <button className="button button-primary auth-submit" type="submit" disabled={submitting || loading}>{submitting ? 'Logging in…' : 'Log in'}</button>
        </form>
        <p className="auth-switch">New to FreshBasket? <Link to="/register">Create an account</Link></p>
      </section>
    </main>
  );
}
