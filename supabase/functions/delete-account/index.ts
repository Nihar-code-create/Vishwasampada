// Deletes the calling user's account: re-verifies their password (so a
// stolen/left-open session can't be used to wipe the account without
// re-proving identity), then removes their profile row and auth.users
// record. Needs the service-role key, which must never ship in the app, so
// this has to run server-side as an edge function rather than as a plain
// client-side Supabase call.
//
// Deploy with: supabase functions deploy delete-account

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.112.3';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return json({ error: 'Missing Authorization header' }, 401);
  }

  let password: string | undefined;
  try {
    const body = await req.json();
    password = body?.password;
  } catch {
    return json({ error: 'Invalid request body' }, 400);
  }

  if (!password) {
    return json({ error: 'Password is required' }, 400);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  // Identifies the caller from their session token.
  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
  });

  const { data: userData, error: userError } = await callerClient.auth.getUser();
  if (userError || !userData?.user) {
    return json({ error: 'Not authenticated' }, 401);
  }

  const { id: userId, email } = userData.user;
  if (!email) {
    return json({ error: 'Account has no email on file' }, 400);
  }

  // Re-proves the password out-of-band, without touching the caller's own
  // session.
  const verifyClient = createClient(supabaseUrl, anonKey);
  const { error: signInError } = await verifyClient.auth.signInWithPassword({ email, password });
  if (signInError) {
    return json({ error: 'Incorrect password' }, 401);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { error: profileError } = await adminClient.from('profiles').delete().eq('id', userId);
  if (profileError) {
    return json({ error: 'Could not delete profile data' }, 500);
  }

  const { error: deleteError } = await adminClient.auth.admin.deleteUser(userId);
  if (deleteError) {
    return json({ error: 'Could not delete account' }, 500);
  }

  return json({ success: true });
});
