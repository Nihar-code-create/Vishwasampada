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
  // Set by AuthModal while its own unquittable post-signup flow (birthday
  // -> celebration) is on screen, so UsernameGate — which also fires on
  // `profile && !profile.username`, true for that entire window too — knows
  // to stay hidden until AuthModal has actually closed, rather than the two
  // trying to show their own separate Modals at once (see UsernameGate's
  // own comment on why that's a real problem on Android, not just untidy).
  const [postSignupFlowActive, setPostSignupFlowActive] = useState(false);

  useEffect(() => {
    loadSession().then((s) => {
      setSession(s);
      setLoading(false);
    });
    return onSessionChange(setSession);
  }, []);

  const userId = session?.user?.id;

  // Finishes any Play purchase that was paid for but never granted —
  // normally one whose verify call was cut off mid-flight. Keyed on
  // userId so it runs once a session is actually available: the verify
  // calls it makes are authenticated, and the server matches each
  // purchase against the signed-in account before granting anything.
  useEffect(() => {
    if (!userId) return;
    // Imported lazily so signing in doesn't pull the billing module (and
    // its store connection) into startup for the many sessions that have
    // nothing to recover.
    import('../lib/playRecovery')
      .then(({ recoverUnfinishedPlayPurchases }) => recoverUnfinishedPlayPurchases())
      .catch(() => {
        // Never worth failing sign-in over; the next launch tries again.
      });
  }, [userId]);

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
    schoolId,
    schoolName,
    schoolArea,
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
        schoolId,
        schoolName,
        schoolArea,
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

  const normalizedRole = profile?.role?.trim().toLowerCase();

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        profile,
        profileError,
        isAdmin: normalizedRole === 'mod',
        isTeamMember: normalizedRole === 'team_member',
        // Who can browse the Users directory (from More) — everyone except
        // students. Mirrors canBrowseUsers on the backend; mods alone can
        // still actually edit a role/restriction or delete an account
        // (isAdmin, checked separately wherever those actions render).
        canViewUsers: !!profile && normalizedRole !== 'student',
        loading,
        signUp,
        signIn,
        signOut,
        refreshProfile,
        postSignupFlowActive,
        setPostSignupFlowActive,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
