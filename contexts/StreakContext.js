import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import { fetchStreak, recordWin } from '../lib/streak';

const StreakContext = createContext(null);

export function StreakProvider({ children }) {
  const { user } = useAuth();
  const [streak, setStreak] = useState(0);
  const [celebration, setCelebration] = useState({ visible: false, streak: 0 });

  const refreshStreak = useCallback(async () => {
    if (!user) {
      setStreak(0);
      return;
    }
    const { streak: value } = await fetchStreak(user.id);
    setStreak(value);
  }, [user]);

  useEffect(() => {
    refreshStreak();
  }, [refreshStreak]);

  const registerWin = useCallback(async () => {
    if (!user) return;
    const { streak: value, alreadyWonToday, error } = await recordWin(user.id);
    if (error) return;
    setStreak(value);
    if (!alreadyWonToday) {
      setCelebration({ visible: true, streak: value });
    }
  }, [user]);

  const hideCelebration = useCallback(() => {
    setCelebration((c) => ({ ...c, visible: false }));
  }, []);

  return (
    <StreakContext.Provider
      value={{ streak, registerWin, refreshStreak, celebration, hideCelebration }}
    >
      {children}
    </StreakContext.Provider>
  );
}

export function useStreak() {
  return useContext(StreakContext);
}
