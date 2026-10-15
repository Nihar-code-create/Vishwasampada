import { getStreak, postStreakWin } from './api';

// Reads the streak without recording a win. The API applies the same
// "lapsed if the last win wasn't today or yesterday" rule server-side.
export async function fetchStreak(_userId) {
  try {
    const { streak } = await getStreak();
    return { streak, error: null };
  } catch (error) {
    console.error('fetchStreak: failed to read profile', error);
    return { streak: 0, error };
  }
}

// Call once per game win. Extends the streak if the last win was yesterday,
// restarts it at 1 if there was a gap, and is a no-op if already won today.
export async function recordWin(_userId) {
  try {
    const { streak, alreadyWonToday } = await postStreakWin();
    return { streak, alreadyWonToday, error: null };
  } catch (error) {
    console.error('recordWin: failed to update profile', error);
    return { streak: 0, alreadyWonToday: false, error };
  }
}
