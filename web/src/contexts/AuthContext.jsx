import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  loadSession,
  onSessionChange,
  apiSignIn,
  apiSignUp,
  apiSignOut,
  getProfile,
} from '../lib/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(() => loadSession());
  const [profile, setProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);

  useEffect(() => onSessionChange(setSession), []);

  useEffect(() => {
    if (!session) {
      setProfile(null);
      return;
    }
    let cancelled = false;
    setProfileLoading(true);
    getProfile()
      .then((data) => {
        if (!cancelled) setProfile(data.profile ?? data);
      })
      .catch(() => {
        if (!cancelled) setProfile(null);
      })
      .finally(() => {
        if (!cancelled) setProfileLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [session?.idToken]);

  // The profile is otherwise only fetched when the session changes, so
  // anything that edits it server-side (the Account page's photo upload)
  // needs a way to pull the new copy down.
  const refreshProfile = useCallback(async () => {
    const data = await getProfile();
    setProfile(data.profile ?? data);
  }, []);

  const signIn = useCallback((creds) => apiSignIn(creds), []);
  const signUp = useCallback((payload) => apiSignUp(payload), []);
  const signOut = useCallback(() => apiSignOut(), []);

  return (
    <AuthContext.Provider
      value={{
        session,
        profile,
        profileLoading,
        refreshProfile,
        isSignedIn: !!session,
        isMod: String(profile?.role).toLowerCase() === 'mod',
        signIn,
        signUp,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}
