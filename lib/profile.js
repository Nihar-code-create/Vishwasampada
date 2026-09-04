import { supabase } from './supabase';

export async function updateAvatar(userId, pfpNumber) {
  const { error } = await supabase
    .from('profiles')
    .update({ pfp_number: pfpNumber })
    .eq('id', userId);

  if (error) {
    console.error('updateAvatar: failed to update profile', error);
    return { error };
  }

  return { error: null };
}

export async function updateProfileDetails(userId, { fullName, mobileNumber, country, state, city }) {
  const { error } = await supabase
    .from('profiles')
    .update({
      full_name: fullName,
      mobile_number: mobileNumber,
      country,
      state,
      city,
    })
    .eq('id', userId);

  if (error) {
    console.error('updateProfileDetails: failed to update profile', error);
    return { error };
  }

  return { error: null };
}

export async function deleteAccount(password) {
  const { data, error } = await supabase.functions.invoke('delete-account', {
    body: { password },
  });

  if (error) {
    // supabase-js reports a non-2xx function response as `error` rather
    // than as `data`, with the JSON body we sent (e.g. "Incorrect
    // password") available on error.context, a raw Response.
    let message = error.message;
    try {
      const body = await error.context?.json();
      if (body?.error) message = body.error;
    } catch {
      // context wasn't JSON — fall back to the default message above.
    }
    console.error('deleteAccount: failed to delete account', error);
    return { error: new Error(message) };
  }
  if (data?.error) {
    return { error: new Error(data.error) };
  }

  return { error: null };
}
