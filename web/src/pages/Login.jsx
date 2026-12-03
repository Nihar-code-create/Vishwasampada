import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { postForgotPasswordRequest } from '../lib/api';
import { postAuthPath } from '../lib/authRedirect';
import ForgotPasswordModal from '../components/ForgotPasswordModal';
import PasswordField from '../components/PasswordField';
import './AuthForm.css';

export default function Login() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [sendingResetCode, setSendingResetCode] = useState(false);
  const [resetEmail, setResetEmail] = useState('');

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await signIn({ email, password });
      navigate(postAuthPath(location), { replace: true });
    } catch (err) {
      setError(err.message || 'Could not sign in');
    } finally {
      setLoading(false);
    }
  }

  // Same shape as the app's AuthModal.handleForgotPassword: reuse whatever
  // is already in the email field instead of asking for it again, and only
  // raise the dialog once the backend has actually accepted the address and
  // sent a code — so a typo surfaces here, not on an OTP screen that will
  // never receive one.
  async function onForgotPassword() {
    const trimmed = email.trim();
    if (!trimmed) {
      setError('Enter your email first.');
      return;
    }
    setError('');
    setSendingResetCode(true);
    try {
      await postForgotPasswordRequest(trimmed);
      setResetEmail(trimmed);
    } catch (err) {
      setError(err.message);
    } finally {
      setSendingResetCode(false);
    }
  }

  return (
    <div className="container auth-page">
      <form className="glass glass-panel auth-form" onSubmit={onSubmit}>
        <h1>Welcome back</h1>
        <p className="text-grey">Sign in with your Vishwasampada account — same one as the app.</p>

        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        <PasswordField
          id="password"
          label="Password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />

        <button
          type="button"
          className="auth-form__forgot"
          onClick={onForgotPassword}
          disabled={sendingResetCode || loading}
        >
          {sendingResetCode ? 'Sending code…' : 'Forgot password?'}
        </button>

        {error && <p className="field-error">{error}</p>}

        <button className="btn btn-accent auth-form__submit" disabled={loading}>
          {loading ? 'Signing in…' : 'Sign in'}
        </button>

        <p className="auth-form__footer text-grey">
          {/* Forwards whatever ProtectedRoute parked in state, so someone
              who followed a shared book/video link and has no account yet
              still lands on it after signing up rather than on Home. */}
          New here?{' '}
          <Link to="/signup" state={location.state} className="text-accent">
            Create an account
          </Link>
        </p>
      </form>

      {resetEmail && (
        <ForgotPasswordModal
          email={resetEmail}
          onClose={() => setResetEmail('')}
          // The session is already persisted by the time this fires, and
          // AuthContext subscribes to that, so there is nothing to hand
          // over — just go where signing in normally would have gone.
          onSignedIn={() => {
            setResetEmail('');
            navigate(postAuthPath(location), { replace: true });
          }}
        />
      )}
    </div>
  );
}
