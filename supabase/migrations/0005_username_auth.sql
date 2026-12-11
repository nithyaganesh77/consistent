-- ============================================================================
-- DUO — Rise Together: Migration 0005 — Username + Password Auth Architecture
-- ============================================================================
-- Implements:
--   1. Unique, case-insensitive usernames on public.profiles
--   2. Server-only public.user_auth_identities mapping (username -> internal auth email)
--      with FORCE RLS and ZERO client access (prevents email/account enumeration)
--   3. Server-only public.auth_login_attempts rate-limiting ledger (login/register/recovery)
--   4. Trigger syncing verified recovery emails from auth.users -> user_auth_identities & profiles
--   5. Zero plaintext password storage (Supabase GoTrue handles password hashing exclusively)
-- ============================================================================

-- 1. Extend public.profiles with unique case-insensitive username + optional verified recovery email
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS username TEXT,
  ADD COLUMN IF NOT EXISTS username_normalized TEXT,
  ADD COLUMN IF NOT EXISTS recovery_email TEXT,
  ADD COLUMN IF NOT EXISTS recovery_email_verified BOOLEAN NOT NULL DEFAULT FALSE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'profiles_username_format_chk'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_username_format_chk
      CHECK (username_normalized IS NULL OR username_normalized ~ '^[a-z0-9_]{3,24}$');
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_username_normalized_unique
  ON public.profiles (username_normalized)
  WHERE username_normalized IS NOT NULL;

-- 2. Server-only username -> Supabase Auth identity mapping (ZERO client access)
CREATE TABLE IF NOT EXISTS public.user_auth_identities (
  user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT NOT NULL,
  username_normalized TEXT NOT NULL UNIQUE CHECK (username_normalized ~ '^[a-z0-9_]{3,24}$'),
  auth_email TEXT NOT NULL UNIQUE,
  recovery_email TEXT,
  recovery_email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.user_auth_identities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_auth_identities FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_auth_identities FROM anon, authenticated;
GRANT ALL ON public.user_auth_identities TO service_role;

DROP TRIGGER IF EXISTS trg_user_auth_identities_updated_at ON public.user_auth_identities;
CREATE TRIGGER trg_user_auth_identities_updated_at
  BEFORE UPDATE ON public.user_auth_identities
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. Server-only authentication rate-limiting ledger (ZERO client access)
CREATE TABLE IF NOT EXISTS public.auth_login_attempts (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  action_type TEXT NOT NULL CHECK (action_type IN ('login', 'register', 'recovery')),
  username_normalized TEXT,
  ip_hash TEXT,
  succeeded BOOLEAN NOT NULL DEFAULT FALSE,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.auth_login_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.auth_login_attempts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.auth_login_attempts FROM anon, authenticated;
GRANT ALL ON public.auth_login_attempts TO service_role;

CREATE INDEX IF NOT EXISTS idx_auth_login_attempts_user
  ON public.auth_login_attempts (action_type, username_normalized, attempted_at DESC);

CREATE INDEX IF NOT EXISTS idx_auth_login_attempts_ip
  ON public.auth_login_attempts (action_type, ip_hash, attempted_at DESC);

-- 4. Update handle_new_user() to populate username & username_normalized from auth metadata
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_display_name TEXT;
  v_username TEXT;
  v_username_norm TEXT;
  v_is_internal_email BOOLEAN;
BEGIN
  v_username := NULLIF(BTRIM(COALESCE(NEW.raw_user_meta_data ->> 'username', '')), '');
  v_username_norm := CASE
    WHEN v_username IS NOT NULL AND LOWER(v_username) ~ '^[a-z0-9_]{3,24}$'
    THEN LOWER(v_username)
    ELSE NULL
  END;

  v_display_name := COALESCE(
    NULLIF(BTRIM(NEW.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(BTRIM(NEW.raw_user_meta_data ->> 'name'), ''),
    v_username,
    'Warrior'
  );

  v_is_internal_email := COALESCE(NEW.email, '') LIKE '%@users.duo.internal';

  INSERT INTO public.profiles (
    id,
    display_name,
    username,
    username_normalized,
    recovery_email,
    recovery_email_verified
  )
  VALUES (
    NEW.id,
    v_display_name,
    v_username,
    v_username_norm,
    CASE WHEN NOT v_is_internal_email AND NEW.email IS NOT NULL THEN NEW.email ELSE NULL END,
    CASE WHEN NOT v_is_internal_email AND NEW.email_confirmed_at IS NOT NULL THEN TRUE ELSE FALSE END
  )
  ON CONFLICT (id) DO UPDATE
    SET display_name = COALESCE(EXCLUDED.display_name, public.profiles.display_name),
        username = COALESCE(EXCLUDED.username, public.profiles.username),
        username_normalized = COALESCE(EXCLUDED.username_normalized, public.profiles.username_normalized);

  INSERT INTO public.user_settings (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.sharing_preferences (user_id, share_character_level, share_challenge_progress)
  VALUES (NEW.id, FALSE, FALSE)
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.notification_preferences (user_id)
  VALUES (NEW.id)
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.character_profiles (user_id, character_name)
  VALUES (NEW.id, v_display_name)
  ON CONFLICT (user_id) DO NOTHING;

  INSERT INTO public.pinterest_boards (user_id, board_url, title, category_slug, is_featured)
  VALUES (
    NEW.id,
    'https://www.pinterest.com/nithyaganesh2352005/motivation/',
    'DUO Motivation Board',
    'discipline',
    TRUE
  )
  ON CONFLICT (user_id, board_url) DO NOTHING;

  RETURN NEW;
END;
$$;

-- 5. Sync verified recovery email changes from auth.users -> user_auth_identities & profiles
-- Runs automatically after user clicks Supabase's official verification email link
CREATE OR REPLACE FUNCTION public.sync_verified_recovery_email()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_is_real_email BOOLEAN;
BEGIN
  v_is_real_email := NEW.email IS NOT NULL
    AND NEW.email <> ''
    AND NEW.email NOT LIKE '%@users.duo.internal';

  IF v_is_real_email AND NEW.email_confirmed_at IS NOT NULL THEN
    UPDATE public.user_auth_identities
    SET auth_email = LOWER(NEW.email),
        recovery_email = LOWER(NEW.email),
        recovery_email_verified = TRUE,
        updated_at = NOW()
    WHERE user_id = NEW.id;

    UPDATE public.profiles
    SET recovery_email = LOWER(NEW.email),
        recovery_email_verified = TRUE,
        updated_at = NOW()
    WHERE id = NEW.id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_email_verified ON auth.users;
CREATE TRIGGER on_auth_user_email_verified
  AFTER UPDATE OF email, email_confirmed_at ON auth.users
  FOR EACH ROW
  WHEN (
    OLD.email IS DISTINCT FROM NEW.email
    OR OLD.email_confirmed_at IS DISTINCT FROM NEW.email_confirmed_at
  )
  EXECUTE FUNCTION public.sync_verified_recovery_email();
