-- ============================================================================
-- DUO — Rise Together: Migration 0007 — Fix handle_new_user() column mismatch
-- ============================================================================
-- Fixes pinterest_boards insert in handle_new_user() (removes nonexistent
-- is_featured column) and preserves vision_boards + DUO Motivation Board seed.
-- ============================================================================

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

  INSERT INTO public.vision_boards (user_id, title)
  SELECT NEW.id, 'My Vision Board'
  WHERE NOT EXISTS (SELECT 1 FROM public.vision_boards WHERE user_id = NEW.id);

  INSERT INTO public.pinterest_boards (user_id, board_url, title, category_slug)
  VALUES (
    NEW.id,
    'https://www.pinterest.com/nithyaganesh2352005/motivation/',
    'DUO Motivation Board',
    'discipline'
  )
  ON CONFLICT (user_id, board_url) DO NOTHING;

  RETURN NEW;
END;
$$;
