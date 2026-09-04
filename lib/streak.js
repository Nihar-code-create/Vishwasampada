import { supabase } from './supabase';

function todayLocalISODate() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function daysBetween(fromISODate, toISODate) {
  const from = new Date(`${fromISODate}T00:00:00`);
  const to = new Date(`${toISODate}T00:00:00`);
  return Math.round((to - from) / 86400000);
}

// Reads the streak without recording a win. If the last win wasn't today or
// yesterday, the streak has lapsed, so this reports 0 even though the stored
// value is only corrected the next time the user actually wins a game.
export async function fetchStreak(userId) {
  const { data, error } = await supabase
    .from('profiles')
    .select('current_streak, last_streak_date')
    .eq('id', userId)
    .single();

  if (error) {
    console.error('fetchStreak: failed to read profile', error);
    return { streak: 0, error };
  }

  const today = todayLocalISODate();
  const { current_streak, last_streak_date } = data;

  if (!last_streak_date) return { streak: 0, error: null };
  const gap = daysBetween(last_streak_date, today);
  if (gap > 1) return { streak: 0, error: null };

  return { streak: current_streak ?? 0, error: null };
}

// Call once per game win. Extends the streak if the last win was yesterday,
// restarts it at 1 if there was a gap, and is a no-op if already won today.
export async function recordWin(userId) {
  const today = todayLocalISODate();

  const { data, error } = await supabase
    .from('profiles')
    .select('current_streak, last_streak_date')
    .eq('id', userId)
    .single();

  if (error) {
    console.error('recordWin: failed to read profile', error);
    return { streak: 0, error };
  }

  const { current_streak, last_streak_date } = data;

  if (last_streak_date === today) {
    return { streak: current_streak ?? 0, alreadyWonToday: true, error: null };
  }

  const nextStreak = last_streak_date && daysBetween(last_streak_date, today) === 1
    ? (current_streak ?? 0) + 1
    : 1;

  const { error: updateError } = await supabase
    .from('profiles')
    .update({ current_streak: nextStreak, last_streak_date: today })
    .eq('id', userId);

  if (updateError) {
    console.error('recordWin: failed to update profile', updateError);
    return { streak: current_streak ?? 0, alreadyWonToday: false, error: updateError };
  }

  return { streak: nextStreak, alreadyWonToday: false, error: null };
}
