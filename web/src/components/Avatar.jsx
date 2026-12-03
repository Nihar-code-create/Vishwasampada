import { getPfpImage } from '../lib/avatars';
import './Avatar.css';

// Browser counterpart of components/Avatar.js in the app, and the same
// precedence: an uploaded photo wins over a numbered preset (the server
// keeps the two mutually exclusive — see uploadProfilePhoto), a preset
// wins over the initial, and the initial is the last resort.
//
// `profile` is the raw row the API returns, so it is snake_case; the
// user-profile endpoint returns camelCase for other people, hence both
// spellings being read here.
export default function Avatar({ profile, email, size = 38, className = '' }) {
  const url = profile?.pfp_url ?? profile?.pfpUrl ?? null;
  const preset = getPfpImage(profile?.pfp_number ?? profile?.pfpNumber);
  const src = url || preset;

  const name = profile?.full_name ?? profile?.fullName ?? email ?? '';
  const initial = (name || '?').trim().charAt(0).toUpperCase() || '?';

  return (
    <span
      className={`avatar ${className}`.trim()}
      style={{ width: size, height: size }}
      data-empty={src ? undefined : 'true'}
    >
      {src ? <img src={src} alt="" loading="lazy" decoding="async" /> : <span className="avatar__initial">{initial}</span>}
    </span>
  );
}
