import { supabase } from './supabase';

export async function getStrictModeApps(userId) {
  const { data, error } = await supabase
    .from('strict_mode_apps')
    .select('id, package_name, app_label, daily_limit_minutes')
    .eq('user_id', userId)
    .order('created_at', { ascending: true });

  if (error) {
    console.error('getStrictModeApps: failed to load apps', error);
    return { data: [], error };
  }
  return { data, error: null };
}

export async function addStrictModeApp(userId, { packageName, appLabel, dailyLimitMinutes }) {
  const { data, error } = await supabase
    .from('strict_mode_apps')
    .upsert(
      { user_id: userId, package_name: packageName, app_label: appLabel, daily_limit_minutes: dailyLimitMinutes },
      { onConflict: 'user_id,package_name' }
    )
    .select('id, package_name, app_label, daily_limit_minutes')
    .single();

  if (error) {
    console.error('addStrictModeApp: failed to add app', error);
    return { data: null, error };
  }
  return { data, error: null };
}

export async function updateStrictModeAppLimit(id, dailyLimitMinutes) {
  const { error } = await supabase
    .from('strict_mode_apps')
    .update({ daily_limit_minutes: dailyLimitMinutes })
    .eq('id', id);

  if (error) {
    console.error('updateStrictModeAppLimit: failed to update limit', error);
    return { error };
  }
  return { error: null };
}

export async function removeStrictModeApp(id) {
  const { error } = await supabase.from('strict_mode_apps').delete().eq('id', id);
  if (error) {
    console.error('removeStrictModeApp: failed to remove app', error);
    return { error };
  }
  return { error: null };
}

export async function setStrictModeEnabled(userId, enabled) {
  const { error } = await supabase
    .from('profiles')
    .update({ strict_mode_enabled: enabled })
    .eq('id', userId);

  if (error) {
    console.error('setStrictModeEnabled: failed to update profile', error);
    return { error };
  }
  return { error: null };
}

// Whether the user has ever set a Strict Mode PIN, without exposing the PIN
// itself to the caller.
export async function hasStrictModePin(userId) {
  const { data, error } = await supabase
    .from('profiles')
    .select('strict_mode_pin')
    .eq('id', userId)
    .single();

  if (error) {
    console.error('hasStrictModePin: failed to check pin', error);
    return { hasPin: false, error };
  }
  return { hasPin: !!data?.strict_mode_pin, error: null };
}

export async function setStrictModePin(userId, pin) {
  const { error } = await supabase
    .from('profiles')
    .update({ strict_mode_pin: pin })
    .eq('id', userId);

  if (error) {
    console.error('setStrictModePin: failed to set pin', error);
    return { error };
  }
  return { error: null };
}

// Compares the given PIN server-side and only ever returns a boolean, so the
// real PIN never has to round-trip into app state to be checked.
export async function verifyStrictModePin(userId, pin) {
  const { data, error } = await supabase
    .from('profiles')
    .select('strict_mode_pin')
    .eq('id', userId)
    .single();

  if (error) {
    console.error('verifyStrictModePin: failed to load pin', error);
    return { valid: false, error };
  }
  return { valid: !!data?.strict_mode_pin && data.strict_mode_pin === pin, error: null };
}
