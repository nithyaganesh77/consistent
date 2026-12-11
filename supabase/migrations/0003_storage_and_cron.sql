-- ============================================================================
-- DUO — Rise Together: Private Media Storage, Realtime Scope & Cron (0003)
-- Free-tier safe: 500 MB soft budget, private signed URLs only, zero friend access.
-- ============================================================================

-- 1. Private storage bucket for personal motivational photos, videos & voice notes
-- Folder convention: `<auth.uid()>/<category>/<uuid>.<ext>`
-- (e.g. `<uid>/motivation/...`, `<uid>/vision/...`, `<uid>/wakeup/...`, `<uid>/future-me/...`)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'private-user-media',
  'private-user-media',
  FALSE,
  26214400, -- 25 MB max per file (photos compressed <= 1.5 MB; prefer YouTube/Pinterest links for long videos)
  ARRAY[
    'image/jpeg',
    'image/png',
    'image/webp',
    'video/mp4',
    'video/webm',
    'video/quicktime',
    'audio/webm',
    'audio/mp4',
    'audio/ogg'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public = FALSE,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 2. Strict owner-only Storage RLS (friends CANNOT read, sign, list, or overwrite each other's media)
DROP POLICY IF EXISTS "private_media_owner_select" ON storage.objects;
CREATE POLICY "private_media_owner_select" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'private-user-media'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND name NOT LIKE '%..%'
  );

DROP POLICY IF EXISTS "private_media_owner_insert" ON storage.objects;
CREATE POLICY "private_media_owner_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'private-user-media'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND name NOT LIKE '%..%'
  );

DROP POLICY IF EXISTS "private_media_owner_update" ON storage.objects;
CREATE POLICY "private_media_owner_update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'private-user-media'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND name NOT LIKE '%..%'
  )
  WITH CHECK (
    bucket_id = 'private-user-media'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND name NOT LIKE '%..%'
  );

DROP POLICY IF EXISTS "private_media_owner_delete" ON storage.objects;
CREATE POLICY "private_media_owner_delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'private-user-media'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND name NOT LIKE '%..%'
  );

-- 3. Private per-user storage usage helper (tracks usage against 500 MB free-tier soft budget)
CREATE OR REPLACE FUNCTION public.get_my_storage_usage_bytes()
RETURNS BIGINT AS $$
  SELECT COALESCE(SUM((metadata->>'size')::BIGINT), 0)
  FROM storage.objects
  WHERE bucket_id = 'private-user-media'
    AND (storage.foldername(name))[1] = auth.uid()::text;
$$ LANGUAGE sql SECURITY DEFINER SET search_path = public, storage;

REVOKE ALL ON FUNCTION public.get_my_storage_usage_bytes() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_storage_usage_bytes() TO authenticated;

-- 4. Enable Supabase Realtime ONLY for authorized DUO room cosmetic cards (never personal habits/logs)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'duo_public_cards'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.duo_public_cards;
    END IF;
  END IF;
END $$;

-- 5. Optional pg_cron schedule for smart push notifications (every 5 minutes)
-- After deploying Edge Functions and setting CRON_SECRET, enable pg_cron + pg_net in
-- Supabase Dashboard -> Database -> Extensions, then run manually in SQL Editor:
--
-- SELECT cron.schedule(
--   'duo-dispatch-notifications',
--   '*/5 * * * *',
--   $$
--   SELECT net.http_post(
--     url := 'https://<YOUR_PROJECT_REF>.supabase.co/functions/v1/send-push-notifications',
--     headers := jsonb_build_object(
--       'Content-Type', 'application/json',
--       'x-cron-secret', '<YOUR_CRON_SECRET>'
--     ),
--     body := '{}'::jsonb
--   );
--   $$
-- );
