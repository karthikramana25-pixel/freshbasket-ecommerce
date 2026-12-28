import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Register() {
  const { register, authError, loading } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '', confirmPassword: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  function validate() {
    const next = {};
    if (!form.name.trim()) next.name = 'Enter your name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) next.email = 'Enter a valid email address.';
    if (form.phone.trim().length > 20) next.phone = 'Phone must be 20 characters or fewer.';
    if (form.password.length < 12 || form.password.length > 128) next.password = 'Use a password between 12 and 128 characters.';
    if (form.confirmPassword !== form.password) next.confirmPassword = 'Passwords do not match.';
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setMessage('');
    if (!validate()) return;
    setSubmitting(true);
    try {
      await register({ name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim() || null, password: form.password });
      navigate('/', { replace: true });
    } catch (error) {
      setErrors(error.fieldErrors || {});
      setMessage(error.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="auth-page">
      <section className="auth-card auth-card-register" aria-labelledby="register-title">
        <p className="eyebrow">Fresh picks start here</p>
        <h1 id="register-title">Create your account</h1>
        <p className="auth-intro">Save your details for a smoother checkout.</p>
        {authError && <p className="auth-notice" role="status">Account service is temporarily unavailable. Please try again shortly.</p>}
        {message && <p className="auth-error" role="alert">{message}</p>}
        <form className="auth-form" onSubmit={handleSubmit} noValidate>
          <label className="form-field" htmlFor="register-name">Full name
            <input id="register-name" name="name" autoComplete="name" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? 'register-name-error' : undefined} />
            {errors.name && <span className="field-error" id="register-name-error">{errors.name}</span>}
          </label>
          <label className="form-field" htmlFor="register-email">Email address
            <input id="register-email" name="email" type="email" autoComplete="email" inputMode="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? 'register-email-error' : undefined} />
            {errors.email && <span className="field-error" id="register-email-error">{errors.email}</span>}
          </label>
          <label className="form-field" htmlFor="register-phone">Phone number <span className="optional-label">(optional)</span>
            <input id="register-phone" name="phone" type="tel" autoComplete="tel" inputMode="tel" value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} aria-invalid={Boolean(errors.phone)} aria-describedby={errors.phone ? 'register-phone-error' : undefined} />
            {errors.phone && <span className="field-error" id="register-phone-error">{errors.phone}</span>}
          </label>
          <div className="form-field">
            <label htmlFor="register-password">Password</label>
            <span className="password-input-wrap"><input id="register-password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} aria-invalid={Boolean(errors.password)} aria-describedby={errors.password ? 'register-password-error' : 'password-hint'} /><button className="password-toggle" type="button" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}>{showPassword ? 'Hide' : 'Show'}</button></span>
            {errors.password ? <span className="field-error" id="register-password-error">{errors.password}</span> : <span className="field-hint" id="password-hint">Use at least 12 characters.</span>}
          </div>
          <div className="form-field">
            <label htmlFor="register-confirm-password">Confirm password</label>
            <span className="password-input-wrap"><input id="register-confirm-password" name="confirmPassword" type={showConfirm ? 'text' : 'password'} autoComplete="new-password" value={form.confirmPassword} onChange={(event) => setForm({ ...form, confirmPassword: event.target.value })} aria-invalid={Boolean(errors.confirmPassword)} aria-describedby={errors.confirmPassword ? 'register-confirm-error' : undefined} /><button className="password-toggle" type="button" onClick={() => setShowConfirm((visible) => !visible)} aria-label={showConfirm ? 'Hide password confirmation' : 'Show password confirmation'} aria-pressed={showConfirm}>{showConfirm ? 'Hide' : 'Show'}</button></span>
            {errors.confirmPassword && <span className="field-error" id="register-confirm-error">{errors.confirmPassword}</span>}
          </div>
          <button className="button button-primary auth-submit" type="submit" disabled={submitting || loading}>{submitting ? 'Creating account…' : 'Create account'}</button>
        </form>
        <p className="auth-switch">Already have an account? <Link to="/login">Log in</Link></p>
      </section>
    </main>
  );
}
