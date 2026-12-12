// Supabase Edge Function: delete-user-account
// Permanently deletes the authenticated user's private media objects (across all subfolders)
// and auth account (cascading cleanly across all PostgreSQL tables via ON DELETE CASCADE).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const MEDIA_FOLDERS = ['', 'motivation', 'vision', 'wakeup', 'future-me'];

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405, headers: corsHeaders });
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return new Response('Unauthorized', { status: 401, headers: corsHeaders });
  }

  const anonClient = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    { global: { headers: { Authorization: authHeader } } }
  );

  const { data: userData, error: userErr } = await anonClient.auth.getUser();
  if (userErr || !userData.user) {
    return new Response('Unauthorized', { status: 401, headers: corsHeaders });
  }

  const adminClient = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
  );

  const uid = userData.user.id;

  // 1. Delete private storage files under `<uid>/` and all category subfolders
  const pathsToDelete: string[] = [];
  for (const folder of MEDIA_FOLDERS) {
    const prefix = folder ? `${uid}/${folder}` : uid;
    const { data: files } = await adminClient.storage
      .from('private-user-media')
      .list(prefix, { limit: 1000 });
    for (const f of files ?? []) {
      if (f.id) {
        pathsToDelete.push(`${prefix}/${f.name}`);
      }
    }
  }
  if (pathsToDelete.length > 0) {
    await adminClient.storage.from('private-user-media').remove(pathsToDelete);
  }

  // 2. Delete auth user (cascades cleanly to all owned tables including AI & distraction tables)
  const { error: deleteErr } = await adminClient.auth.admin.deleteUser(uid);
  if (deleteErr) {
    return Response.json({ error: deleteErr.message }, { status: 500, headers: corsHeaders });
  }

  return Response.json({ ok: true, deleted: true, filesRemoved: pathsToDelete.length }, { headers: corsHeaders });
});
