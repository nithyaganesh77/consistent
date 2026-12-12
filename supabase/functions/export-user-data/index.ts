// Supabase Edge Function: export-user-data
// Allows an authenticated user to export ONLY their own private data as JSON
// (including AI preferences, distraction summaries, RL state & daily insights).

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return new Response('Unauthorized', { status: 401, headers: corsHeaders });
  }

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_ANON_KEY') ?? '',
    { global: { headers: { Authorization: authHeader } } }
  );

  const { data: userData, error: userErr } = await supabase.auth.getUser();
  if (userErr || !userData.user) {
    return new Response('Unauthorized', { status: 401, headers: corsHeaders });
  }

  const tables = [
    'profiles',
    'user_settings',
    'sharing_preferences',
    'character_profiles',
    'character_inventory',
    'habits',
    'habit_schedules',
    'habit_logs',
    'wakeup_logs',
    'sleep_logs',
    'focus_sessions',
    'xp_transactions',
    'coin_transactions',
    'user_achievements',
    'personal_rewards',
    'pinterest_pins',
    'pinterest_boards',
    'motivation_items',
    'vision_board_items',
    'future_self_messages',
    'personal_commitments',
    'daily_plans',
    'daily_reflections',
    'comeback_logs',
    'challenges',
    'challenge_members',
    'ai_preferences',
    'distraction_daily_summaries',
    'distraction_hourly_summaries',
    'ai_intervention_events',
    'ai_intervention_outcomes',
    'ai_learning_state',
    'ai_model_versions',
    'ai_daily_insights',
    'device_notification_registrations',
    'user_entitlements',
  ];

  const payload: Record<string, unknown> = {
    exported_at: new Date().toISOString(),
    app: 'DUO — Rise Together',
    user_id: userData.user.id,
  };

  for (const table of tables) {
    const { data } = await supabase.from(table).select('*');
    payload[table] = data ?? [];
  }

  return new Response(JSON.stringify(payload, null, 2), {
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
      'Content-Disposition': `attachment; filename="duo-export-${new Date().toISOString().slice(0, 10)}.json"`,
    },
  });
});
