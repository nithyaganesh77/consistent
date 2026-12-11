-- ============================================================================
-- DUO — Rise Together: Post-Migration Privacy & RLS Audit Script (Read-Only)
-- Run manually in Supabase SQL Editor AFTER applying 0001 through 0005.
-- ============================================================================

-- 1. Confirm EVERY table in public has RLS enabled AND forced
SELECT
  schemaname,
  tablename,
  rowsecurity AS rls_enabled,
  (SELECT relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = schemaname AND c.relname = tablename) AS rls_forced
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;

-- 1b. Confirm server-only auth mapping, OAuth token & rate-limit tables have ZERO client policies
SELECT tablename, policyname, roles
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN (
    'user_auth_identities',
    'auth_login_attempts',
    'invite_redemption_attempts',
    'pinterest_oauth_connections',
    'pinterest_oauth_states'
  );

-- 2. Confirm private-user-media bucket is strictly private (public = false)
SELECT id, name, public, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id = 'private-user-media';

-- 3. Confirm Realtime publication includes ONLY duo_public_cards (NO habits/logs/wakeup/reflections)
SELECT schemaname, tablename
FROM pg_publication_tables
WHERE pubname = 'supabase_realtime'
  AND schemaname = 'public';

-- 4. Confirm seeded reference counts (18 poster categories, 17 achievements)
SELECT
  (SELECT COUNT(*) FROM public.poster_categories) AS poster_categories_count,
  (SELECT COUNT(*) FROM public.achievements) AS achievements_count;
