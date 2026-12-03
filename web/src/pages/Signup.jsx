import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { postAuthPath } from '../lib/authRedirect';
import PasswordField from '../components/PasswordField';
import './AuthForm.css';

export default function Signup() {
  const { signUp } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setError('');
    if (password.length < 8) {
      setError('Password must be at least 8 characters');
      return;
    }
    setLoading(true);
    try {
      await signUp({ fullName, email, mobileNumber, password });
      // Same destination Login would have used — the shared link that
      // sent them here, if there was one.
      navigate(postAuthPath(location), { replace: true });
    } catch (err) {
      setError(err.message || 'Could not create your account');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="container auth-page">
      <form className="glass glass-panel auth-form" onSubmit={onSubmit}>
        <h1>Create your account</h1>
        <p className="text-grey">
          One account for the app and the website — you can finish your profile (occupation, school,
          etc.) any time from Account.
        </p>

        <div className="field">
          <label htmlFor="fullName">Full name</label>
          <input id="fullName" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
        </div>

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

        <div className="field">
          <label htmlFor="mobileNumber">Mobile number</label>
          <input
            id="mobileNumber"
            type="tel"
            autoComplete="tel"
            value={mobileNumber}
            onChange={(e) => setMobileNumber(e.target.value)}
          />
        </div>

        <PasswordField
          id="password"
          label="Password"
          autoComplete="new-password"
          required
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />

        {error && <p className="field-error">{error}</p>}

        <button className="btn btn-accent auth-form__submit" disabled={loading}>
          {loading ? 'Creating account…' : 'Create account'}
        </button>

        <p className="auth-form__footer text-grey">
          Already have an account?{' '}
          <Link to="/login" state={location.state} className="text-accent">
            Sign in
          </Link>
        </p>
      </form>
    </div>
  );
}
