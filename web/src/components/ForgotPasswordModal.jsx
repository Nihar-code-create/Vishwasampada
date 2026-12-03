import { useEffect, useState } from 'react';
import {
  postForgotPasswordRequest,
  postForgotPasswordVerify,
  postForgotPasswordReset,
  postForgotPasswordSession,
} from '../lib/api';
import PasswordField from './PasswordField';
import './ForgotPasswordModal.css';

// The app's components/ForgotPasswordModal.js, ported step for step so a
// reset started on the web and one started in the app ask for the same
// things in the same order against the same three endpoints. Copy is
// lifted from lib/translations/en.js; the web has no i18n layer yet, so
// it is inline English here rather than keyed.
//
// Login has already confirmed the address is registered and asked the
// backend to send a code before this mounts — hence no email step, just
// the OTP, then an optional new password.
export default function ForgotPasswordModal({ email, onClose, onSignedIn }) {
  const [step, setStep] = useState('otp');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  // Mid-request is the one time closing is refused: the reset call either
  // lands or it doesn't, and tearing the dialog down in between loses the
  // only place its outcome could be reported.
  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape' && !loading) onClose();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose, loading]);

  async function resendCode() {
    setError('');
    setInfo('');
    setLoading(true);
    try {
      await postForgotPasswordRequest(email);
      setInfo('A new code was sent to your email.');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function verifyCode(e) {
    e.preventDefault();
    const trimmed = code.trim();
    if (!trimmed) {
      setError('Enter the code sent to your email.');
      return;
    }
    setError('');
    setInfo('');
    setLoading(true);
    try {
      await postForgotPasswordVerify(email, trimmed);
      setStep('confirm');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  // Entering the OTP already proved they control the address, which is the
  // same thing a password proves — so skipping the change signs them in
  // rather than sending them back to a form they came here unable to fill.
  async function skipAndSignIn() {
    setError('');
    setInfo('');
    setLoading(true);
    try {
      await postForgotPasswordSession(email, code.trim());
      onSignedIn();
    } catch (err) {
      // The code is spent either way, so there is no going back to the OTP
      // step; the message is all this can offer.
      setError(err.message);
      setLoading(false);
    }
  }

  async function submitNewPassword(e) {
    e.preventDefault();
    if (!newPassword || !confirmNewPassword) {
      setError('Enter your new password twice.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setError('Passwords do not match.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      // The same code the verify step used — the backend wants it again
      // as proof, and it stays valid across both calls.
      const session = await postForgotPasswordReset(email, code.trim(), newPassword);
      // The backend signs them in with the password it just set, so there
      // is normally nothing left to do here but leave. It is only
      // best-effort though: when no session comes back the password still
      // changed, and the done screen is what tells them to sign in.
      if (session) {
        onSignedIn();
        return;
      }
      setStep('done');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const title = {
    otp: 'Enter verification code',
    confirm: 'Code verified',
    newPassword: 'Set a new password',
    done: 'Password changed',
  }[step];

  return (
    <div
      className="fp-modal"
      onClick={() => !loading && onClose()}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="fp-modal__card glass glass-strong" onClick={(e) => e.stopPropagation()}>
        <div className="fp-modal__header">
          <h2 className="fp-modal__title">{title}</h2>
          <button
            type="button"
            className="fp-modal__close"
            onClick={onClose}
            disabled={loading}
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        {step === 'otp' && (
          <form onSubmit={verifyCode} className="fp-modal__body">
            <p className="fp-modal__helper">Enter the OTP sent to the mail: {email}</p>
            <div className="field">
              <label htmlFor="fp-code">Verification code</label>
              <input
                id="fp-code"
                // Brings up a numeric keypad on mobile and lets both iOS and
                // Android offer the code straight from the SMS/mail notification.
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="fp-modal__resend"
              onClick={resendCode}
              disabled={loading}
            >
              Resend code
            </button>
            <Feedback error={error} info={info} />
            <button className="btn btn-accent fp-modal__submit" disabled={loading}>
              {loading ? 'Verifying…' : 'Verify'}
            </button>
          </form>
        )}

        {step === 'confirm' && (
          <div className="fp-modal__body">
            <p className="fp-modal__helper">Would you like to change your password now?</p>
            <Feedback error={error} info={info} />
            <div className="fp-modal__row">
              <button
                type="button"
                className="btn btn-glass fp-modal__half"
                onClick={skipAndSignIn}
                disabled={loading}
              >
                {loading ? 'Signing in…' : 'Skip for now'}
              </button>
              <button
                type="button"
                className="btn btn-accent fp-modal__half"
                disabled={loading}
                onClick={() => {
                  setError('');
                  setInfo('');
                  setStep('newPassword');
                }}
              >
                Change password
              </button>
            </div>
          </div>
        )}

        {step === 'newPassword' && (
          <form onSubmit={submitNewPassword} className="fp-modal__body">
            <PasswordField
              label="New password"
              placeholder="New password"
              autoComplete="new-password"
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
            />
            <PasswordField
              label="Re-enter new password"
              placeholder="Re-enter new password"
              autoComplete="new-password"
              value={confirmNewPassword}
              onChange={(e) => setConfirmNewPassword(e.target.value)}
            />
            <Feedback error={error} info={info} />
            <button className="btn btn-accent fp-modal__submit" disabled={loading}>
              {loading ? 'Changing…' : 'Change password'}
            </button>
          </form>
        )}

        {step === 'done' && (
          <div className="fp-modal__body">
            <p className="fp-modal__helper">You can now log in with your new password.</p>
            <button type="button" className="btn btn-accent fp-modal__submit" onClick={onClose}>
              Done
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// An error supersedes a stale "code resent" rather than stacking under it.
function Feedback({ error, info }) {
  if (error) return <p className="field-error">{error}</p>;
  if (info) return <p className="fp-modal__info">{info}</p>;
  return null;
}
