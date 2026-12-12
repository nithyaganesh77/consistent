-- ============================================================================
-- DUO — Rise Together: Migration 0010
-- 1. Production atomic notification claiming + Vault-backed pg_cron/pg_net dispatch
-- 2. Private AI Coach, Distraction Summaries & Contextual Bandit RL Schema (9 tables)
-- Strict owner-only RLS on every personal table. Zero friend access. Zero embedded secrets.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- PART A: Atomic Notification Claiming & Vault-Backed Cron Dispatch
-- ----------------------------------------------------------------------------
ALTER TABLE public.notifications
  ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS dispatch_run_id UUID,
  ADD COLUMN IF NOT EXISTS last_dispatch_error TEXT;

ALTER TABLE public.notifications
  DROP CONSTRAINT IF EXISTS notifications_status_check;

ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_status_check
  CHECK (status IN ('pending', 'processing', 'sent', 'failed', 'dismissed', 'snoozed'));

CREATE INDEX IF NOT EXISTS idx_notifications_claimable
  ON public.notifications (status, scheduled_for)
  WHERE status IN ('pending', 'processing');

CREATE TABLE IF NOT EXISTS public.notification_dispatch_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trigger_source TEXT NOT NULL DEFAULT 'cron',
  enqueued_count INT NOT NULL DEFAULT 0,
  claimed_count INT NOT NULL DEFAULT 0,
  dispatched_count INT NOT NULL DEFAULT 0,
  failed_count INT NOT NULL DEFAULT 0,
  skipped_quiet_count INT NOT NULL DEFAULT 0,
  http_status INT,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.notification_dispatch_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_dispatch_runs FORCE ROW LEVEL SECURITY;
-- Zero client policies on notification_dispatch_runs (service_role / postgres only)

-- Atomically claim due pending notifications using SKIP LOCKED so overlapping
-- cron jobs never double-send the same reminder. Reclaims stale >10m locks.
CREATE OR REPLACE FUNCTION public.claim_due_notifications_tx(
  p_batch_size INT DEFAULT 50,
  p_run_id UUID DEFAULT gen_random_uuid()
)
RETURNS SETOF public.notifications AS $$
BEGIN
  RETURN QUERY
  WITH candidate AS (
    SELECT n.id
    FROM public.notifications n
    WHERE (
        (n.status = 'pending' AND n.scheduled_for <= NOW())
        OR (n.status = 'processing' AND n.claimed_at < NOW() - INTERVAL '10 minutes')
      )
      AND n.retry_count < 3
    ORDER BY n.scheduled_for ASC
    LIMIT GREATEST(1, LEAST(COALESCE(p_batch_size, 50), 200))
    FOR UPDATE SKIP LOCKED
  )
  UPDATE public.notifications n
  SET status = 'processing',
      claimed_at = NOW(),
      dispatch_run_id = p_run_id
  FROM candidate
  WHERE n.id = candidate.id
  RETURNING n.*;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.claim_due_notifications_tx(INT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_due_notifications_tx(INT, UUID) TO service_role;

-- Vault-backed pg_net HTTP dispatcher (NEVER embeds CRON_SECRET in SQL or cron.job!)
-- Operator stores secrets securely once in Supabase Vault:
--   SELECT vault.create_secret('<CRON_SECRET>', 'duo_cron_secret', 'DUO cron header secret');
--   SELECT vault.create_secret('https://<ref>.supabase.co', 'duo_project_url', 'DUO Supabase URL');
CREATE OR REPLACE FUNCTION public.dispatch_due_notifications_via_vault()
RETURNS BIGINT AS $$
DECLARE
  v_cron_secret TEXT;
  v_project_url TEXT;
  v_req_id BIGINT;
BEGIN
  -- Always run the DB-side timezone-aware enqueuer first
  PERFORM public.enqueue_due_notifications_tx();

  IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
    RETURN NULL;
  END IF;

  SELECT decrypted_secret INTO v_cron_secret
  FROM vault.decrypted_secrets
  WHERE name = 'duo_cron_secret'
  LIMIT 1;

  SELECT decrypted_secret INTO v_project_url
  FROM vault.decrypted_secrets
  WHERE name = 'duo_project_url'
  LIMIT 1;

  IF v_cron_secret IS NULL OR v_project_url IS NULL THEN
    INSERT INTO public.notification_dispatch_runs (trigger_source, notes)
    VALUES ('pg_cron_vault', 'Vault secret duo_cron_secret or duo_project_url not yet seeded');
    RETURN NULL;
  END IF;

  SELECT net.http_post(
    url := rtrim(v_project_url, '/') || '/functions/v1/send-push-notifications',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', v_cron_secret
    ),
    body := jsonb_build_object('source', 'pg_cron_vault')
  ) INTO v_req_id;

  RETURN v_req_id;
EXCEPTION WHEN OTHERS THEN
  INSERT INTO public.notification_dispatch_runs (trigger_source, notes)
  VALUES ('pg_cron_vault', left(SQLERRM, 200));
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions, vault;

REVOKE ALL ON FUNCTION public.dispatch_due_notifications_via_vault() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.dispatch_due_notifications_via_vault() TO service_role;

-- Replace the enqueue-only cron schedule with the unified Vault-backed dispatch schedule every 5 min
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('duo-enqueue-notifications')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'duo-enqueue-notifications');

    PERFORM cron.unschedule('duo-dispatch-notifications')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'duo-dispatch-notifications');

    PERFORM cron.schedule(
      'duo-dispatch-notifications',
      '*/5 * * * *',
      $cron$SELECT public.dispatch_due_notifications_via_vault();$cron$
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'cron.schedule update skipped: %', SQLERRM;
END $$;

-- ----------------------------------------------------------------------------
-- PART B: Owner-Only AI Coach, Distraction Summaries & RL Tables (9 tables)
-- Aggregate insights only; raw UsageStats events stay strictly on-device.
-- ----------------------------------------------------------------------------

-- 1. User AI & Distraction Preferences
CREATE TABLE IF NOT EXISTS public.ai_preferences (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  distraction_tracking_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ai_personalization_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  cloud_sync_ai_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  max_reminders_per_day INT NOT NULL DEFAULT 5 CHECK (max_reminders_per_day BETWEEN 1 AND 12),
  approved_reminder_windows JSONB NOT NULL DEFAULT '["06:00-09:00","12:00-14:00","17:00-21:00"]'::jsonb,
  distracting_apps JSONB NOT NULL DEFAULT '[]'::jsonb,
  preferred_motivation_styles TEXT[] NOT NULL DEFAULT ARRAY['discipline','consistency','future-self'],
  retention_days INT NOT NULL DEFAULT 90 CHECK (retention_days BETWEEN 7 AND 365),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Daily Aggregated Distraction Summaries (no raw app inventory or timestamps)
CREATE TABLE IF NOT EXISTS public.distraction_daily_summaries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  summary_date DATE NOT NULL,
  total_distraction_minutes INT NOT NULL DEFAULT 0 CHECK (total_distraction_minutes >= 0),
  distracting_openings INT NOT NULL DEFAULT 0 CHECK (distracting_openings >= 0),
  app_switches INT NOT NULL DEFAULT 0 CHECK (app_switches >= 0),
  social_media_minutes INT NOT NULL DEFAULT 0 CHECK (social_media_minutes >= 0),
  focus_distraction_openings INT NOT NULL DEFAULT 0 CHECK (focus_distraction_openings >= 0),
  focus_distraction_minutes INT NOT NULL DEFAULT 0 CHECK (focus_distraction_minutes >= 0),
  first_distraction_after_wake_time TIME,
  peak_distraction_hour INT CHECK (peak_distraction_hour IS NULL OR (peak_distraction_hour BETWEEN 0 AND 23)),
  avg_session_minutes NUMERIC(6,2) NOT NULL DEFAULT 0,
  top_distracting_app TEXT,
  app_breakdown JSONB NOT NULL DEFAULT '[]'::jsonb,
  data_source TEXT NOT NULL DEFAULT 'unavailable' CHECK (
    data_source IN ('android_usage_stats', 'manual_report', 'unavailable')
  ),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, summary_date)
);

-- 3. Hourly Aggregated Distraction & Focus Summaries
CREATE TABLE IF NOT EXISTS public.distraction_hourly_summaries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  summary_date DATE NOT NULL,
  hour_of_day INT NOT NULL CHECK (hour_of_day BETWEEN 0 AND 23),
  distraction_minutes INT NOT NULL DEFAULT 0 CHECK (distraction_minutes >= 0),
  openings_count INT NOT NULL DEFAULT 0 CHECK (openings_count >= 0),
  focus_minutes INT NOT NULL DEFAULT 0 CHECK (focus_minutes >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, summary_date, hour_of_day)
);

-- 4. Contextual Bandit Intervention Decision Events
CREATE TABLE IF NOT EXISTS public.ai_intervention_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  decision_id TEXT NOT NULL UNIQUE,
  action_id TEXT NOT NULL,
  selection_probability NUMERIC(6,5) NOT NULL CHECK (selection_probability > 0 AND selection_probability <= 1),
  algorithm TEXT NOT NULL DEFAULT 'linucb_thompson_hybrid',
  model_version INT NOT NULL DEFAULT 1,
  context_features JSONB NOT NULL DEFAULT '[]'::jsonb,
  context_summary TEXT NOT NULL DEFAULT '',
  observation_window_minutes INT NOT NULL DEFAULT 120,
  was_exploration BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Contextual Bandit Observed Outcomes & Bounded Rewards
CREATE TABLE IF NOT EXISTS public.ai_intervention_outcomes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  decision_id TEXT NOT NULL UNIQUE,
  event_id UUID REFERENCES public.ai_intervention_events(id) ON DELETE CASCADE,
  habit_completed BOOLEAN NOT NULL DEFAULT FALSE,
  focus_completed BOOLEAN NOT NULL DEFAULT FALSE,
  minimum_started BOOLEAN NOT NULL DEFAULT FALSE,
  comeback_completed BOOLEAN NOT NULL DEFAULT FALSE,
  user_feedback TEXT NOT NULL DEFAULT 'none' CHECK (
    user_feedback IN ('helpful', 'unhelpful', 'dismissed', 'none')
  ),
  raw_reward NUMERIC(6,3) NOT NULL DEFAULT 0,
  normalized_reward NUMERIC(6,4) NOT NULL DEFAULT 0 CHECK (normalized_reward BETWEEN -1 AND 1),
  observed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Per-User Independent Reinforcement Learning Model State
CREATE TABLE IF NOT EXISTS public.ai_learning_state (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  algorithm TEXT NOT NULL DEFAULT 'linucb_thompson_hybrid',
  model_version INT NOT NULL DEFAULT 1,
  total_observations INT NOT NULL DEFAULT 0 CHECK (total_observations >= 0),
  parameters JSONB NOT NULL DEFAULT '{}'::jsonb,
  last_trained_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Model Version Snapshots (supports safe rollback)
CREATE TABLE IF NOT EXISTS public.ai_model_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  version_number INT NOT NULL CHECK (version_number >= 1),
  algorithm TEXT NOT NULL DEFAULT 'linucb_thompson_hybrid',
  total_observations INT NOT NULL DEFAULT 0,
  parameters_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, version_number)
);

-- 8. Private Daily AI Insights & Behavioral Reports
CREATE TABLE IF NOT EXISTS public.ai_daily_insights (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  insight_date DATE NOT NULL,
  headline TEXT NOT NULL DEFAULT '',
  insights JSONB NOT NULL DEFAULT '[]'::jsonb,
  recommendations JSONB NOT NULL DEFAULT '[]'::jsonb,
  daily_report JSONB NOT NULL DEFAULT '{}'::jsonb,
  sample_size INT NOT NULL DEFAULT 0,
  confidence_level TEXT NOT NULL DEFAULT 'cold_start',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, insight_date)
);

-- 9. Multi-Platform Notification Channel Registrations (prevents Web Push + Android duplicate pings)
CREATE TABLE IF NOT EXISTS public.device_notification_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  device_id TEXT NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('web_push', 'android_local', 'android_fcm')),
  channel_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  push_token_or_endpoint TEXT,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, device_id, platform)
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_distraction_daily_user_date
  ON public.distraction_daily_summaries (user_id, summary_date DESC);
CREATE INDEX IF NOT EXISTS idx_distraction_hourly_user_date
  ON public.distraction_hourly_summaries (user_id, summary_date DESC, hour_of_day);
CREATE INDEX IF NOT EXISTS idx_ai_events_user_created
  ON public.ai_intervention_events (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_outcomes_user_observed
  ON public.ai_intervention_outcomes (user_id, observed_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_insights_user_date
  ON public.ai_daily_insights (user_id, insight_date DESC);

-- Strict Owner-Only RLS on all 9 new tables (ZERO partner / friend / anon access)
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'ai_preferences',
    'distraction_daily_summaries',
    'distraction_hourly_summaries',
    'ai_intervention_events',
    'ai_intervention_outcomes',
    'ai_learning_state',
    'ai_model_versions',
    'ai_daily_insights',
    'device_notification_registrations'
  ]
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('DROP POLICY IF EXISTS "owner_all_%I" ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY "owner_all_%I" ON public.%I FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);',
      tbl, tbl
    );
  END LOOP;
END $$;

-- User-triggered privacy wipe & RL model reset RPC
CREATE OR REPLACE FUNCTION public.clear_my_ai_and_distraction_data_tx(
  p_clear_distractions BOOLEAN DEFAULT TRUE,
  p_reset_rl_model BOOLEAN DEFAULT TRUE
)
RETURNS JSONB AS $$
DECLARE
  v_uid UUID := auth.uid();
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_clear_distractions THEN
    DELETE FROM public.distraction_daily_summaries WHERE user_id = v_uid;
    DELETE FROM public.distraction_hourly_summaries WHERE user_id = v_uid;
  END IF;

  IF p_reset_rl_model THEN
    DELETE FROM public.ai_intervention_outcomes WHERE user_id = v_uid;
    DELETE FROM public.ai_intervention_events WHERE user_id = v_uid;
    DELETE FROM public.ai_learning_state WHERE user_id = v_uid;
    DELETE FROM public.ai_model_versions WHERE user_id = v_uid;
    DELETE FROM public.ai_daily_insights WHERE user_id = v_uid;
  END IF;

  RETURN jsonb_build_object(
    'ok', TRUE,
    'clearedDistractions', p_clear_distractions,
    'resetModel', p_reset_rl_model
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

REVOKE ALL ON FUNCTION public.clear_my_ai_and_distraction_data_tx(BOOLEAN, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clear_my_ai_and_distraction_data_tx(BOOLEAN, BOOLEAN) TO authenticated;
