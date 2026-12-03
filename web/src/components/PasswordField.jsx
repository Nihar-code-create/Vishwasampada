import { useId, useState } from 'react';
import './PasswordField.css';

// The app's components/PasswordField.js, ported. Extracted for the same
// reason it was there: Login, Signup and ForgotPasswordModal all need the
// same show/hide input, and three copies of the toggle would drift.
//
// The toggle flips `type` between password and text rather than hiding a
// second input, so the browser keeps one field, one value and one
// autofill target.
export default function PasswordField({
  id,
  label,
  placeholder,
  value,
  onChange,
  autoComplete,
  required,
  minLength,
}) {
  const [visible, setVisible] = useState(false);
  // A generated fallback so the label still points at its own input when
  // the caller doesn't name one (the reset dialog's two fields).
  const autoId = useId();
  const inputId = id || autoId;

  return (
    <div className="field">
      {label && <label htmlFor={inputId}>{label}</label>}
      <div className="password-field">
        <input
          id={inputId}
          type={visible ? 'text' : 'password'}
          placeholder={placeholder}
          autoComplete={autoComplete}
          autoCapitalize="none"
          required={required}
          minLength={minLength}
          value={value}
          onChange={onChange}
        />
        <button
          // Without this it inherits type="submit" and every reveal would
          // submit the form it sits in.
          type="button"
          className="password-field__eye"
          onClick={() => setVisible((v) => !v)}
          // The control is the toggle, so it is labelled by what it does,
          // while aria-pressed carries the state. Labelling it "Password
          // shown" instead would leave a screen reader no way to tell the
          // two apart.
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
          // Revealing is a view-only convenience; it should never be a
          // stop on the way from the field to the submit button.
          tabIndex={-1}
        >
          {visible ? (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
              <line x1="1" y1="1" x2="23" y2="23" />
            </svg>
          ) : (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z" />
              <circle cx="12" cy="12" r="3" />
            </svg>
          )}
        </button>
      </div>
    </div>
  );
}
