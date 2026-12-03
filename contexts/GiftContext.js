import { createContext, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import { claimCareerPlannerGift, fetchPendingCareerPlannerGift } from '../lib/careerPlanner';

const GiftContext = createContext(null);

export function GiftProvider({ children }) {
  const { user } = useAuth();
  const [pendingGift, setPendingGift] = useState(null);

  useEffect(() => {
    if (!user) {
      setPendingGift(null);
      return;
    }
    fetchPendingCareerPlannerGift().then(({ gift }) => {
      if (gift) setPendingGift(gift);
    });
  }, [user]);

  const claimAndHide = async () => {
    if (!pendingGift) return;
    await claimCareerPlannerGift(pendingGift.id);
    setPendingGift(null);
  };

  return (
    <GiftContext.Provider value={{ pendingGift, claimAndHide }}>
      {children}
    </GiftContext.Provider>
  );
}

export function useGift() {
  return useContext(GiftContext);
}
