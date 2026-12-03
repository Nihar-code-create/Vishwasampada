import { useMemo, useState } from 'react';
import { getAdminUsers, patchUserRole, postUserRestriction } from '../lib/api';
import { useApiData, useDebouncedValue, invalidateApiCache } from '../lib/useApiData';
import { usePagination } from '../lib/usePagination';
import { ROLES, roleInfo } from '../lib/roles';
import Avatar from '../components/Avatar';
import Pagination from '../components/Pagination';
import DashboardBackLink from '../components/DashboardBackLink';
import './ContentPage.css';
import './Users.css';

// The mod user directory — the browser counterpart of UsersPage.js in the
// app, against the same /admin/users endpoints. Everything here is gated
// server-side too (canBrowseUsers / isAdmin in the Lambda), so a non-mod
// who guesses the URL gets a 403 rather than a list.
//
// Search is done client-side over the loaded page rather than re-querying
// per keystroke: the endpoint already caps at 500 rows and returns the
// whole directory in one go, so filtering in place is both faster and
// kinder to the Lambda.
export default function Users() {
  const { data, loading, error, refresh } = useApiData('admin-users', () => getAdminUsers(), { ttlMs: 30_000 });
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 200);
  const [selectedId, setSelectedId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');

  // Memoised so the filter below isn't recomputed on every keystroke's
  // re-render just because `data?.users ?? []` minted a new array.
  const users = useMemo(() => data?.users ?? [], [data]);

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        (u.full_name || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q)
    );
  }, [users, debouncedSearch]);

  const { page, setPage, pageCount, pageItems } = usePagination(filtered, 20);
  const selected = users.find((u) => u.id === selectedId) ?? null;

  async function apply(fn) {
    setActionError('');
    setBusy(true);
    try {
      await fn();
      invalidateApiCache('admin-users');
      await refresh();
    } catch (err) {
      setActionError(err.message || 'That did not work.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container content-page">
      <DashboardBackLink />
      <div className="content-page__header">
        <h1>Users</h1>
        <div className="field content-page__search">
          <input
            placeholder="Search by name, username or email…"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
      </div>

      {loading && !data && <p className="content-page__empty">Loading the directory…</p>}
      {error && !loading && <p className="content-page__error">Couldn't load users — {error.message}</p>}
      {!!actionError && <p className="content-page__error">{actionError}</p>}
      {!loading && !error && filtered.length === 0 && <p className="content-page__empty">Nobody matches that search.</p>}

      {filtered.length > 0 && (
        <>
          <p className="users__count">
            {filtered.length} {filtered.length === 1 ? 'person' : 'people'}
          </p>

          <ul className="users__list">
            {pageItems.map((user) => {
              const role = roleInfo(user.role);
              return (
                <li key={user.id}>
                  <button type="button" className="glass users__row" onClick={() => setSelectedId(user.id)}>
                    <Avatar profile={user} email={user.email} size={40} />
                    <span className="users__identity">
                      <span className="users__name">{user.full_name || 'Unnamed'}</span>
                      <span className="users__sub">
                        {user.username ? `@${user.username}` : user.email || '—'}
                      </span>
                    </span>
                    <span className="users__role" style={{ '--role-color': role.color }}>
                      {role.label}
                    </span>
                    {user.blocked && <span className="users__flag users__flag--blocked">Blocked</span>}
                    {!user.blocked && user.suspended_until && <span className="users__flag">Suspended</span>}
                  </button>
                </li>
              );
            })}
          </ul>

          <Pagination page={page} pageCount={pageCount} onChange={setPage} />
        </>
      )}

      {selected && (
        <UserDetail
          user={selected}
          busy={busy}
          onClose={() => setSelectedId(null)}
          onRole={(role) => apply(() => patchUserRole(selected.id, role))}
          onRestrict={(body) => apply(() => postUserRestriction(selected.id, body))}
        />
      )}
    </div>
  );
}

function UserDetail({ user, busy, onClose, onRole, onRestrict }) {
  const [hours, setHours] = useState(24);
  const role = roleInfo(user.role);

  return (
    <div className="users__sheet" onClick={onClose} role="dialog" aria-modal="true" aria-label={user.full_name || 'User'}>
      <div className="users__sheet-card glass glass-strong" onClick={(e) => e.stopPropagation()}>
        <button className="users__sheet-close" onClick={onClose} aria-label="Close">
          ✕
        </button>

        <div className="users__sheet-head">
          <Avatar profile={user} email={user.email} size={56} />
          <div>
            <h2>{user.full_name || 'Unnamed'}</h2>
            {!!user.username && <p className="text-grey">@{user.username}</p>}
            {!!user.email && <p className="text-grey">{user.email}</p>}
          </div>
        </div>

        <dl className="users__facts">
          {!!user.mobile_number && (
            <>
              <dt>Mobile</dt>
              <dd>{user.mobile_number}</dd>
            </>
          )}
          {!!(user.city || user.state || user.country) && (
            <>
              <dt>Location</dt>
              <dd>{[user.city, user.state, user.country].filter(Boolean).join(', ')}</dd>
            </>
          )}
          <dt>Role</dt>
          <dd style={{ color: role.color }}>{role.label}</dd>
          <dt>Status</dt>
          <dd>
            {user.blocked
              ? 'Blocked'
              : user.suspended_until
                ? `Suspended until ${new Date(user.suspended_until).toLocaleString()}`
                : 'Active'}
          </dd>
        </dl>

        <div className="users__section">
          <h3>Role</h3>
          <div className="users__chips">
            {ROLES.map((r) => (
              <button
                key={r.key}
                type="button"
                className={`users__chip${r.key === role.key ? ' is-current' : ''}`}
                disabled={busy || r.key === role.key}
                onClick={() => onRole(r.key)}
              >
                {r.label}
              </button>
            ))}
          </div>
        </div>

        <div className="users__section">
          <h3>Restriction</h3>
          <div className="users__chips">
            <button type="button" className="users__chip" disabled={busy} onClick={() => onRestrict({ type: 'none' })}>
              Lift
            </button>
            <button
              type="button"
              className="users__chip users__chip--danger"
              disabled={busy}
              onClick={() => onRestrict({ type: 'block' })}
            >
              Block
            </button>
          </div>
          <div className="users__suspend">
            <label htmlFor="suspend-hours">Suspend for</label>
            <input
              id="suspend-hours"
              type="number"
              min="1"
              max="8760"
              value={hours}
              onChange={(e) => setHours(Number(e.target.value))}
            />
            <span className="text-grey">hours</span>
            <button
              type="button"
              className="users__chip"
              disabled={busy || !(hours > 0)}
              onClick={() => onRestrict({ type: 'suspend', hours })}
            >
              Apply
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
