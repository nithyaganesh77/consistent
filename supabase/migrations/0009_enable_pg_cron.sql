-- ============================================================================
-- DUO — Rise Together: Migration 0009 — Attempt Free-Tier pg_cron Enqueue Job
-- ============================================================================
-- Enables pg_cron & pg_net if permitted on the project and schedules the
-- in-database timezone-aware notification generator every 5 minutes (no secrets).
-- Note: External HTTP push dispatch via pg_net + CRON_SECRET is also documented
-- in 0003_storage_and_cron.sql and can call send-push-notifications directly.
-- ============================================================================

DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'pg_cron not auto-enabled via migration: %', SQLERRM;
END $$;

DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'pg_net not auto-enabled via migration: %', SQLERRM;
END $$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('duo-enqueue-notifications')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'duo-enqueue-notifications');

    PERFORM cron.schedule(
      'duo-enqueue-notifications',
      '*/5 * * * *',
      $cron$SELECT public.enqueue_due_notifications_tx();$cron$
    );
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'cron.schedule skipped: %', SQLERRM;
END $$;
