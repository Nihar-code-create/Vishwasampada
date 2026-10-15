import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiSignIn, apiSignOut, apiSignUp, getProfile, loadSession, onSessionChange } from '../lib/api';
import { syncStrictModeToNative } from '../lib/strictMode';
import { syncBlockedApps } from '../lib/strictModeNative';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState(null);
  const [profileError, setProfileError] = useState(null);

  useEffect(() => {
    loadSession().then((s) => {
      setSession(s);
      setLoading(false);
    });
    return onSessionChange(setSession);
  }, []);

  const userId = session?.user?.id;

  // Re-reads the caller's own profile row from the API. Exposed as
  // refreshProfile so screens that care about the current role — like
  // Notifications, for the admin-only button — can pull a fresh value
  // instead of relying on whatever was fetched at login.
  const refreshProfile = useCallback(async () => {
    if (!userId) {
      setProfile(null);
      // Clears any restrictions left over from a previous account so a
      // signed-out device doesn't stay blocking apps for nobody.
      syncBlockedApps(false, []);
      return;
    }
    try {
      const data = await getProfile();
      setProfile(data);
      setProfileError(null);
      syncStrictModeToNative(!!data?.strict_mode_enabled);
    } catch (error) {
      // Previously swallowed silently, leaving profile as null with no
      // indication anything went wrong — every screen reading `profile`
      // (Account, the admin-only Notifications button) just rendered blank
      // with no error and no way to retry. Surfacing it lets those screens
      // show an actual message instead.
      setProfile(null);
      setProfileError(error);
    }
  }, [userId]);

  useEffect(() => {
    refreshProfile();
  }, [refreshProfile]);

  const signUp = async ({
    email,
    password,
    fullName,
    mobileNumber,
    country,
    state,
    city,
    occupation,
    schoolName,
    schoolClass,
    rollNumber,
    tutorIdPhoto,
  }) => {
    try {
      const newSession = await apiSignUp({
        email,
        password,
        fullName,
        mobileNumber,
        country,
        state,
        city,
        occupation,
        schoolName,
        schoolClass,
        rollNumber,
        tutorIdPhotoBase64: tutorIdPhoto?.base64,
        tutorIdPhotoMimeType: tutorIdPhoto?.mimeType,
      });
      return { data: newSession };
    } catch (error) {
      return { error };
    }
  };

  const signIn = async ({ email, password }) => {
    try {
      const newSession = await apiSignIn({ email, password });
      return { data: newSession };
    } catch (error) {
      return { error };
    }
  };

  const signOut = async () => {
    await apiSignOut();
  };

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        profile,
        profileError,
        isAdmin: profile?.role?.trim().toLowerCase() === 'mod',
        isTeamMember: profile?.role?.trim().toLowerCase() === 'team_member',
        loading,
        signUp,
        signIn,
        signOut,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
