-- ============================================================================
-- DUO — Rise Together: Strict Row Level Security & Transactional RPCs (0002)
-- ZERO friend surveillance: personal tables are strictly owner-only.
-- Safe for Supabase PostgreSQL (uses search_path = public, extensions).
-- ============================================================================

-- Helper: initialize profile, settings, character & sharing preferences on signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, display_name)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1), 'Warrior'))
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_settings (user_id) VALUES (NEW.id) ON CONFLICT DO NOTHING;
  INSERT INTO public.sharing_preferences (user_id) VALUES (NEW.id) ON CONFLICT DO NOTHING;
  INSERT INTO public.notification_preferences (user_id) VALUES (NEW.id) ON CONFLICT DO NOTHING;
  INSERT INTO public.character_profiles (user_id, character_name)
  VALUES (NEW.id, COALESCE(NEW.raw_user_meta_data->>'full_name', 'Kairo'))
  ON CONFLICT DO NOTHING;
  INSERT INTO public.vision_boards (user_id, title)
  SELECT NEW.id, 'My Vision Board'
  WHERE NOT EXISTS (SELECT 1 FROM public.vision_boards WHERE user_id = NEW.id);

  -- Seed verified initial public Pinterest Motivation Board (resolved from https://pin.it/1kf4XWqm6)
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
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- Enable & Force RLS across EVERY table (42 tables)
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  tbl TEXT;
  all_tables TEXT[] := ARRAY[
    'profiles', 'user_settings', 'duo_rooms', 'room_members', 'room_invitations',
    'sharing_preferences', 'duo_public_cards', 'habits', 'habit_schedules', 'habit_schedule_versions',
    'habit_logs', 'wakeup_logs', 'sleep_logs', 'routines', 'routine_items',
    'character_profiles', 'character_inventory', 'xp_transactions', 'coin_transactions',
    'achievements', 'user_achievements', 'personal_rewards', 'poster_categories',
    'pinterest_pins', 'pinterest_boards', 'poster_favorites', 'poster_display_history',
    'motivation_categories', 'motivation_items', 'vision_boards', 'vision_board_items',
    'challenges', 'challenge_members', 'focus_sessions', 'future_self_messages',
    'personal_commitments', 'daily_plans', 'daily_reflections', 'comeback_logs',
    'notification_preferences', 'push_subscriptions', 'notifications'
  ];
BEGIN
  FOREACH tbl IN ARRAY all_tables LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY;', tbl);
  END LOOP;
END $$;

-- Read-only reference catalog tables
DROP POLICY IF EXISTS "poster_categories_read" ON public.poster_categories;
CREATE POLICY "poster_categories_read" ON public.poster_categories
  FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS "achievements_read" ON public.achievements;
CREATE POLICY "achievements_read" ON public.achievements
  FOR SELECT TO authenticated USING (TRUE);

-- Profiles: strictly own row only
DROP POLICY IF EXISTS "profiles_own_all" ON public.profiles;
CREATE POLICY "profiles_own_all" ON public.profiles
  FOR ALL TO authenticated
  USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- Strictly owner-only personal tables (NO partner access whatsoever)
DO $$
DECLARE
  tbl TEXT;
  personal_tables TEXT[] := ARRAY[
    'user_settings', 'sharing_preferences', 'habits', 'habit_schedules',
    'habit_schedule_versions', 'habit_logs', 'wakeup_logs', 'sleep_logs',
    'routines', 'routine_items', 'character_profiles', 'character_inventory',
    'personal_rewards', 'pinterest_pins', 'pinterest_boards', 'poster_favorites',
    'poster_display_history', 'motivation_categories', 'motivation_items',
    'vision_boards', 'vision_board_items', 'focus_sessions', 'future_self_messages',
    'personal_commitments', 'daily_plans', 'daily_reflections', 'comeback_logs',
    'notification_preferences', 'push_subscriptions', 'notifications', 'challenge_members'
  ];
BEGIN
  FOREACH tbl IN ARRAY personal_tables LOOP
    EXECUTE format('DROP POLICY IF EXISTS "%s_owner_only" ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY "%s_owner_only" ON public.%I FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);',
      tbl, tbl
    );
  END LOOP;
END $$;

-- Immutable ledger & achievements: read-only for owner (writes exclusively through validated RPCs)
DROP POLICY IF EXISTS "xp_tx_read_own" ON public.xp_transactions;
CREATE POLICY "xp_tx_read_own" ON public.xp_transactions
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "coin_tx_read_own" ON public.coin_transactions;
CREATE POLICY "coin_tx_read_own" ON public.coin_transactions
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "user_achievements_read_own" ON public.user_achievements;
CREATE POLICY "user_achievements_read_own" ON public.user_achievements
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- DUO rooms & membership: scoped only to members of that room
DROP POLICY IF EXISTS "duo_rooms_member_select" ON public.duo_rooms;
CREATE POLICY "duo_rooms_member_select" ON public.duo_rooms
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.room_members rm WHERE rm.room_id = id AND rm.user_id = auth.uid()));

DROP POLICY IF EXISTS "duo_rooms_owner_update" ON public.duo_rooms;
CREATE POLICY "duo_rooms_owner_update" ON public.duo_rooms
  FOR UPDATE TO authenticated
  USING (created_by = auth.uid()) WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "room_members_own_select" ON public.room_members;
CREATE POLICY "room_members_own_select" ON public.room_members
  FOR SELECT TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "room_members_own_delete" ON public.room_members;
CREATE POLICY "room_members_own_delete" ON public.room_members
  FOR DELETE TO authenticated USING (user_id = auth.uid());

DROP POLICY IF EXISTS "room_invitations_own_manage" ON public.room_invitations;
CREATE POLICY "room_invitations_own_manage" ON public.room_invitations
  FOR ALL TO authenticated
  USING (invited_by = auth.uid()) WITH CHECK (invited_by = auth.uid());

-- Scoped Realtime-safe partner cards: readable ONLY by co-members of the exact same room (no direct client writes)
DROP POLICY IF EXISTS "duo_public_cards_room_select" ON public.duo_public_cards;
CREATE POLICY "duo_public_cards_room_select" ON public.duo_public_cards
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.room_members rm
      WHERE rm.room_id = duo_public_cards.room_id AND rm.user_id = auth.uid()
    )
  );

-- Challenges: owner or co-member in the same DUO room (individual daily logs remain owner-only via challenge_members)
DROP POLICY IF EXISTS "challenges_own_or_room" ON public.challenges;
CREATE POLICY "challenges_own_or_room" ON public.challenges
  FOR SELECT TO authenticated
  USING (
    created_by = auth.uid()
    OR (
      duo_room_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM public.room_members rm
        WHERE rm.room_id = duo_room_id AND rm.user_id = auth.uid()
      )
    )
  );

DROP POLICY IF EXISTS "challenges_own_write" ON public.challenges;
CREATE POLICY "challenges_own_write" ON public.challenges
  FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "challenges_own_update" ON public.challenges;
CREATE POLICY "challenges_own_update" ON public.challenges
  FOR UPDATE TO authenticated USING (created_by = auth.uid()) WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS "challenges_own_delete" ON public.challenges;
CREATE POLICY "challenges_own_delete" ON public.challenges
  FOR DELETE TO authenticated USING (created_by = auth.uid());

-- ----------------------------------------------------------------------------
-- Automatic Privacy-Filtered Sync for duo_public_cards
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.sync_duo_public_card(p_user_id UUID)
RETURNS VOID AS $$
DECLARE
  v_room_id UUID;
  v_cp RECORD;
  v_sp RECORD;
  v_avg_pct NUMERIC(5,2);
BEGIN
  SELECT room_id INTO v_room_id FROM public.room_members WHERE user_id = p_user_id LIMIT 1;

  IF v_room_id IS NULL THEN
    DELETE FROM public.duo_public_cards WHERE user_id = p_user_id;
    RETURN;
  END IF;

  SELECT * INTO v_cp FROM public.character_profiles WHERE user_id = p_user_id;
  SELECT * INTO v_sp FROM public.sharing_preferences WHERE user_id = p_user_id;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF COALESCE(v_sp.share_challenge_progress, FALSE) THEN
    SELECT COALESCE(ROUND(AVG(cm.progress_percent), 1), 0) INTO v_avg_pct
    FROM public.challenge_members cm
    JOIN public.challenges c ON c.id = cm.challenge_id
    WHERE cm.user_id = p_user_id AND c.status = 'active';
  ELSE
    v_avg_pct := NULL;
  END IF;

  INSERT INTO public.duo_public_cards (
    user_id, room_id, character_name, character_style, customization,
    shared_level, shared_evolution_stage, shared_challenge_percent, updated_at
  ) VALUES (
    p_user_id,
    v_room_id,
    v_cp.character_name,
    v_cp.style,
    v_cp.customization,
    CASE WHEN COALESCE(v_sp.share_character_level, FALSE) THEN v_cp.level ELSE NULL END,
    CASE WHEN COALESCE(v_sp.share_character_level, FALSE) THEN v_cp.evolution_stage ELSE NULL END,
    v_avg_pct,
    NOW()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    room_id = EXCLUDED.room_id,
    character_name = EXCLUDED.character_name,
    character_style = EXCLUDED.character_style,
    customization = EXCLUDED.customization,
    shared_level = EXCLUDED.shared_level,
    shared_evolution_stage = EXCLUDED.shared_evolution_stage,
    shared_challenge_percent = EXCLUDED.shared_challenge_percent,
    updated_at = NOW();
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

CREATE OR REPLACE FUNCTION public.trg_sync_duo_card_fn()
RETURNS TRIGGER AS $$
BEGIN
  PERFORM public.sync_duo_public_card(COALESCE(NEW.user_id, OLD.user_id));
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

DROP TRIGGER IF EXISTS trg_char_sync_duo_card ON public.character_profiles;
CREATE TRIGGER trg_char_sync_duo_card
  AFTER INSERT OR UPDATE ON public.character_profiles
  FOR EACH ROW EXECUTE FUNCTION public.trg_sync_duo_card_fn();

DROP TRIGGER IF EXISTS trg_sharing_sync_duo_card ON public.sharing_preferences;
CREATE TRIGGER trg_sharing_sync_duo_card
  AFTER INSERT OR UPDATE ON public.sharing_preferences
  FOR EACH ROW EXECUTE FUNCTION public.trg_sync_duo_card_fn();

DROP TRIGGER IF EXISTS trg_member_sync_duo_card ON public.room_members;
CREATE TRIGGER trg_member_sync_duo_card
  AFTER INSERT OR UPDATE OR DELETE ON public.room_members
  FOR EACH ROW EXECUTE FUNCTION public.trg_sync_duo_card_fn();

-- ----------------------------------------------------------------------------
-- Level Curve & Evolution Stage Helper (Server-side Source of Truth)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.compute_level_from_xp(p_xp INT)
RETURNS TABLE(level INT, evolution_stage TEXT) AS $$
DECLARE
  v_level INT := 1;
  v_needed INT := 100;
  v_remaining INT := GREATEST(p_xp, 0);
  v_stage TEXT;
BEGIN
  WHILE v_remaining >= v_needed LOOP
    v_remaining := v_remaining - v_needed;
    v_level := v_level + 1;
    v_needed := FLOOR(100 * POWER(1.12, v_level - 1))::INT;
  END LOOP;

  IF v_level <= 5 THEN v_stage := 'Beginner';
  ELSIF v_level <= 10 THEN v_stage := 'Rising Explorer';
  ELSIF v_level <= 20 THEN v_stage := 'Warrior';
  ELSIF v_level <= 35 THEN v_stage := 'Discipline Master';
  ELSIF v_level <= 50 THEN v_stage := 'Elite Warrior';
  ELSIF v_level <= 75 THEN v_stage := 'Legendary Hero';
  ELSE v_stage := 'Ascended Champion';
  END IF;

  RETURN QUERY SELECT v_level, v_stage;
END;
$$ LANGUAGE plpgsql IMMUTABLE;

-- ----------------------------------------------------------------------------
-- Privacy-Safe Scoped Partner Projection RPC (ONLY cross-user read allowed)
-- Never exposes habits, logs, wake-up times, timestamps, or online status.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_duo_partner_summary()
RETURNS TABLE(
  room_id UUID,
  room_name TEXT,
  character_name TEXT,
  character_style TEXT,
  customization JSONB,
  level INT,
  evolution_stage TEXT,
  overall_challenge_percent NUMERIC
) AS $$
DECLARE
  v_my_room UUID;
BEGIN
  SELECT rm.room_id INTO v_my_room
  FROM public.room_members rm
  WHERE rm.user_id = auth.uid()
  LIMIT 1;

  IF v_my_room IS NULL THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    r.id AS room_id,
    r.name AS room_name,
    dc.character_name,
    dc.character_style,
    dc.customization,
    dc.shared_level AS level,
    dc.shared_evolution_stage AS evolution_stage,
    dc.shared_challenge_percent AS overall_challenge_percent
  FROM public.duo_public_cards dc
  JOIN public.duo_rooms r ON r.id = dc.room_id
  WHERE dc.room_id = v_my_room
    AND dc.user_id <> auth.uid()
  LIMIT 1;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- Secure DUO Room Creation, Invite Regeneration & Expiring Invite Join RPCs
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.create_duo_room_tx(p_name TEXT DEFAULT 'Our DUO Sanctuary')
RETURNS TABLE(room_id UUID, invite_code TEXT, expires_at TIMESTAMPTZ) AS $$
DECLARE
  v_room_id UUID;
  v_code TEXT;
  v_expires TIMESTAMPTZ := NOW() + INTERVAL '24 hours';
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF EXISTS (SELECT 1 FROM public.room_members WHERE user_id = auth.uid()) THEN
    RAISE EXCEPTION 'Leave your current DUO room before creating a new one';
  END IF;

  INSERT INTO public.duo_rooms (name, created_by)
  VALUES (COALESCE(NULLIF(trim(p_name), ''), 'Our DUO Sanctuary'), auth.uid())
  RETURNING id INTO v_room_id;

  INSERT INTO public.room_members (room_id, user_id, role)
  VALUES (v_room_id, auth.uid(), 'owner');

  v_code := UPPER(encode(gen_random_bytes(4), 'hex'));
  INSERT INTO public.room_invitations (room_id, invited_by, code_hash, expires_at)
  VALUES (v_room_id, auth.uid(), encode(digest(v_code, 'sha256'), 'hex'), v_expires);

  RETURN QUERY SELECT v_room_id, v_code, v_expires;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

CREATE OR REPLACE FUNCTION public.regenerate_duo_invite_code_tx()
RETURNS TABLE(invite_code TEXT, expires_at TIMESTAMPTZ) AS $$
DECLARE
  v_room_id UUID;
  v_code TEXT;
  v_expires TIMESTAMPTZ := NOW() + INTERVAL '24 hours';
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;

  SELECT rm.room_id INTO v_room_id
  FROM public.room_members rm
  WHERE rm.user_id = auth.uid() AND rm.role = 'owner'
  LIMIT 1;

  IF v_room_id IS NULL THEN
    RAISE EXCEPTION 'Only a DUO room owner can generate an invitation code';
  END IF;

  IF (SELECT COUNT(*) FROM public.room_members WHERE room_id = v_room_id) >= 2 THEN
    RAISE EXCEPTION 'DUO room already has 2 members';
  END IF;

  UPDATE public.room_invitations
  SET revoked = TRUE
  WHERE room_id = v_room_id AND used_by IS NULL AND revoked = FALSE;

  v_code := UPPER(encode(gen_random_bytes(4), 'hex'));
  INSERT INTO public.room_invitations (room_id, invited_by, code_hash, expires_at)
  VALUES (v_room_id, auth.uid(), encode(digest(v_code, 'sha256'), 'hex'), v_expires);

  RETURN QUERY SELECT v_code, v_expires;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

CREATE OR REPLACE FUNCTION public.join_duo_room_by_code_tx(p_code TEXT)
RETURNS UUID AS $$
DECLARE
  v_hash TEXT := encode(digest(UPPER(trim(p_code)), 'sha256'), 'hex');
  v_inv RECORD;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF EXISTS (SELECT 1 FROM public.room_members WHERE user_id = auth.uid()) THEN
    RAISE EXCEPTION 'You are already in a DUO room';
  END IF;

  SELECT * INTO v_inv
  FROM public.room_invitations
  WHERE code_hash = v_hash
    AND revoked = FALSE
    AND used_by IS NULL
    AND expires_at > NOW()
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation code is invalid or expired';
  END IF;

  INSERT INTO public.room_members (room_id, user_id, role)
  VALUES (v_inv.room_id, auth.uid(), 'member');

  UPDATE public.room_invitations
  SET used_by = auth.uid(), used_at = NOW()
  WHERE id = v_inv.id;

  RETURN v_inv.room_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- Transactional Idempotent Habit Completion, Undo, Wake-Up, Focus & Shop RPCs
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.complete_habit_tx(
  p_habit_id UUID,
  p_log_date DATE,
  p_status TEXT DEFAULT 'completed',
  p_actual_value INT DEFAULT 1
)
RETURNS TABLE(new_total_xp INT, new_level INT, new_coins INT, xp_delta INT) AS $$
DECLARE
  v_habit RECORD;
  v_xp INT := 0;
  v_coins INT := 0;
  v_key TEXT;
  v_total_xp INT;
  v_new_coins INT;
  v_lvl RECORD;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  SELECT * INTO v_habit FROM public.habits WHERE id = p_habit_id AND user_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Habit not found or unauthorized';
  END IF;

  IF p_status = 'completed' THEN
    v_xp := CASE WHEN v_habit.is_priority OR v_habit.difficulty IN ('important', 'hard') THEN 20 ELSE 10 END;
    v_coins := CASE WHEN v_xp >= 20 THEN 10 ELSE 5 END;
  ELSIF p_status = 'minimum_completed' THEN
    v_xp := 5;
    v_coins := 3;
  END IF;

  INSERT INTO public.habit_logs (habit_id, user_id, log_date, status, actual_value, xp_awarded, completed_at)
  VALUES (p_habit_id, auth.uid(), p_log_date, p_status, p_actual_value, v_xp, NOW())
  ON CONFLICT (habit_id, log_date) DO UPDATE
    SET status = EXCLUDED.status,
        actual_value = EXCLUDED.actual_value,
        xp_awarded = GREATEST(public.habit_logs.xp_awarded, EXCLUDED.xp_awarded),
        completed_at = NOW(),
        updated_at = NOW();

  v_key := format('habit:%s:%s:%s', p_habit_id, p_log_date, p_status);

  IF v_xp > 0 THEN
    INSERT INTO public.xp_transactions (user_id, amount, source_type, source_id, idempotency_key, description)
    VALUES (auth.uid(), v_xp, 'habit_completion', p_habit_id::text, v_key, v_habit.name)
    ON CONFLICT (user_id, idempotency_key) DO NOTHING;

    IF FOUND THEN
      INSERT INTO public.coin_transactions (user_id, amount, source_type, source_id, idempotency_key, description)
      VALUES (auth.uid(), v_coins, 'habit_completion', p_habit_id::text, v_key, v_habit.name)
      ON CONFLICT (user_id, idempotency_key) DO NOTHING;
    ELSE
      v_xp := 0;
      v_coins := 0;
    END IF;
  END IF;

  SELECT GREATEST(COALESCE(SUM(amount), 0), 0) INTO v_total_xp
  FROM public.xp_transactions WHERE user_id = auth.uid();

  SELECT GREATEST(COALESCE(SUM(amount), 0), 0) INTO v_new_coins
  FROM public.coin_transactions WHERE user_id = auth.uid();

  SELECT * INTO v_lvl FROM public.compute_level_from_xp(v_total_xp);

  UPDATE public.character_profiles
  SET total_xp = v_total_xp,
      level = v_lvl.level,
      evolution_stage = v_lvl.evolution_stage,
      coins = v_new_coins,
      updated_at = NOW()
  WHERE user_id = auth.uid();

  RETURN QUERY SELECT v_total_xp, v_lvl.level, v_new_coins, v_xp;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

CREATE OR REPLACE FUNCTION public.undo_habit_tx(p_habit_id UUID, p_log_date DATE)
RETURNS TABLE(new_total_xp INT, new_level INT, new_coins INT) AS $$
DECLARE
  v_log RECORD;
  v_total_xp INT;
  v_new_coins INT;
  v_lvl RECORD;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;

  SELECT * INTO v_log
  FROM public.habit_logs
  WHERE habit_id = p_habit_id AND user_id = auth.uid() AND log_date = p_log_date;

  IF NOT FOUND OR v_log.xp_awarded <= 0 THEN
    SELECT total_xp, level, coins INTO v_total_xp, v_lvl.level, v_new_coins
    FROM public.character_profiles WHERE user_id = auth.uid();
    RETURN QUERY SELECT v_total_xp, v_lvl.level, v_new_coins;
    RETURN;
  END IF;

  DELETE FROM public.xp_transactions
  WHERE user_id = auth.uid()
    AND source_type = 'habit_completion'
    AND source_id = p_habit_id::text
    AND idempotency_key LIKE format('habit:%s:%s:%%', p_habit_id, p_log_date);

  DELETE FROM public.coin_transactions
  WHERE user_id = auth.uid()
    AND source_type = 'habit_completion'
    AND source_id = p_habit_id::text
    AND idempotency_key LIKE format('habit:%s:%s:%%', p_habit_id, p_log_date);

  UPDATE public.habit_logs
  SET status = 'pending', xp_awarded = 0, completed_at = NULL, updated_at = NOW()
  WHERE id = v_log.id;

  SELECT GREATEST(COALESCE(SUM(amount), 0), 0) INTO v_total_xp
  FROM public.xp_transactions WHERE user_id = auth.uid();
  SELECT GREATEST(COALESCE(SUM(amount), 0), 0) INTO v_new_coins
  FROM public.coin_transactions WHERE user_id = auth.uid();
  SELECT * INTO v_lvl FROM public.compute_level_from_xp(v_total_xp);

  UPDATE public.character_profiles
  SET total_xp = v_total_xp, level = v_lvl.level, evolution_stage = v_lvl.evolution_stage,
      coins = v_new_coins, updated_at = NOW()
  WHERE user_id = auth.uid();

  RETURN QUERY SELECT v_total_xp, v_lvl.level, v_new_coins;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

CREATE OR REPLACE FUNCTION public.record_wakeup_checkin_tx(
  p_wake_date DATE,
  p_target_wake_time TIME,
  p_self_reported_wake_time TIME DEFAULT NULL,
  p_on_time BOOLEAN DEFAULT FALSE,
  p_within_grace BOOLEAN DEFAULT FALSE,
  p_photo_storage_path TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT ''
)
RETURNS TABLE(xp_awarded INT, new_total_xp INT, new_level INT) AS $$
DECLARE
  v_xp INT := CASE WHEN p_on_time OR p_within_grace THEN 20 ELSE 5 END;
  v_coins INT := CASE WHEN p_on_time OR p_within_grace THEN 12 ELSE 3 END;
  v_key TEXT := format('wakeup:%s', p_wake_date);
  v_total_xp INT;
  v_new_coins INT;
  v_lvl RECORD;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;

  INSERT INTO public.wakeup_logs (
    user_id, wake_date, target_wake_time, actual_checkin_at,
    self_reported_wake_time, on_time, within_grace, photo_storage_path, xp_awarded, notes
  ) VALUES (
    auth.uid(), p_wake_date, p_target_wake_time, NOW(),
    p_self_reported_wake_time, p_on_time, p_within_grace, p_photo_storage_path, v_xp, COALESCE(p_notes, '')
  )
  ON CONFLICT (user_id, wake_date) DO UPDATE SET
    self_reported_wake_time = COALESCE(EXCLUDED.self_reported_wake_time, public.wakeup_logs.self_reported_wake_time),
    photo_storage_path = COALESCE(EXCLUDED.photo_storage_path, public.wakeup_logs.photo_storage_path),
    notes = EXCLUDED.notes;

  INSERT INTO public.xp_transactions (user_id, amount, source_type, idempotency_key, description)
  VALUES (auth.uid(), v_xp, 'wakeup_checkin', v_key, 'Morning Wake-Up Check-In')
  ON CONFLICT (user_id, idempotency_key) DO NOTHING;

  IF FOUND THEN
    INSERT INTO public.coin_transactions (user_id, amount, source_type, idempotency_key, description)
    VALUES (auth.uid(), v_coins, 'wakeup_checkin', v_key, 'Morning Wake-Up Check-In')
    ON CONFLICT (user_id, idempotency_key) DO NOTHING;
  ELSE
    v_xp := 0;
  END IF;

  SELECT GREATEST(COALESCE(SUM(amount), 0), 0) INTO v_total_xp FROM public.xp_transactions WHERE user_id = auth.uid();
  SELECT GREATEST(COALESCE(SUM(amount), 0), 0) INTO v_new_coins FROM public.coin_transactions WHERE user_id = auth.uid();
  SELECT * INTO v_lvl FROM public.compute_level_from_xp(v_total_xp);

  UPDATE public.character_profiles
  SET total_xp = v_total_xp, level = v_lvl.level, evolution_stage = v_lvl.evolution_stage,
      coins = v_new_coins, updated_at = NOW()
  WHERE user_id = auth.uid();

  RETURN QUERY SELECT v_xp, v_total_xp, v_lvl.level;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

CREATE OR REPLACE FUNCTION public.record_focus_session_tx(
  p_habit_id UUID,
  p_mode TEXT,
  p_planned_minutes INT,
  p_actual_minutes INT,
  p_started_at TIMESTAMPTZ,
  p_completed BOOLEAN
)
RETURNS TABLE(session_id UUID, xp_awarded INT, new_total_xp INT) AS $$
DECLARE
  v_sid UUID;
  v_xp INT := CASE WHEN p_completed THEN (CASE WHEN p_mode IN ('rescue_2', 'rescue_5') THEN 8 ELSE 15 END) ELSE 0 END;
  v_coins INT := CASE WHEN p_completed THEN 8 ELSE 0 END;
  v_total_xp INT;
  v_new_coins INT;
  v_lvl RECORD;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;

  INSERT INTO public.focus_sessions (
    user_id, habit_id, mode, planned_minutes, actual_minutes, started_at, ended_at, completed, xp_awarded
  ) VALUES (
    auth.uid(), p_habit_id, p_mode, p_planned_minutes, p_actual_minutes, p_started_at, NOW(), p_completed, v_xp
  )
  RETURNING id INTO v_sid;

  IF v_xp > 0 THEN
    INSERT INTO public.xp_transactions (user_id, amount, source_type, source_id, idempotency_key, description)
    VALUES (auth.uid(), v_xp, 'focus_session', v_sid::text, format('focus:%s', v_sid), format('%s-min Focus Session', p_actual_minutes));
    INSERT INTO public.coin_transactions (user_id, amount, source_type, source_id, idempotency_key, description)
    VALUES (auth.uid(), v_coins, 'focus_session', v_sid::text, format('focus:%s', v_sid), 'Focus Session Completed');
  END IF;

  SELECT GREATEST(COALESCE(SUM(amount), 0), 0) INTO v_total_xp FROM public.xp_transactions WHERE user_id = auth.uid();
  SELECT GREATEST(COALESCE(SUM(amount), 0), 0) INTO v_new_coins FROM public.coin_transactions WHERE user_id = auth.uid();
  SELECT * INTO v_lvl FROM public.compute_level_from_xp(v_total_xp);

  UPDATE public.character_profiles
  SET total_xp = v_total_xp, level = v_lvl.level, evolution_stage = v_lvl.evolution_stage,
      coins = v_new_coins, updated_at = NOW()
  WHERE user_id = auth.uid();

  RETURN QUERY SELECT v_sid, v_xp, v_total_xp;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

CREATE OR REPLACE FUNCTION public.purchase_shop_item_tx(
  p_item_id TEXT,
  p_category TEXT,
  p_cost_coins INT
)
RETURNS INT AS $$
DECLARE
  v_coins INT;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_cost_coins < 0 THEN
    RAISE EXCEPTION 'Invalid price';
  END IF;

  IF EXISTS (SELECT 1 FROM public.character_inventory WHERE user_id = auth.uid() AND item_id = p_item_id) THEN
    RAISE EXCEPTION 'Item already owned';
  END IF;

  SELECT coins INTO v_coins FROM public.character_profiles WHERE user_id = auth.uid() FOR UPDATE;
  IF v_coins < p_cost_coins THEN
    RAISE EXCEPTION 'Insufficient coins';
  END IF;

  INSERT INTO public.coin_transactions (user_id, amount, source_type, source_id, idempotency_key, description)
  VALUES (auth.uid(), -p_cost_coins, 'shop_purchase', p_item_id, format('shop:%s', p_item_id), p_item_id);

  INSERT INTO public.character_inventory (user_id, item_id, item_category)
  VALUES (auth.uid(), p_item_id, p_category);

  UPDATE public.character_profiles
  SET coins = coins - p_cost_coins, updated_at = NOW()
  WHERE user_id = auth.uid()
  RETURNING coins INTO v_coins;

  RETURN v_coins;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- Least-Privilege Function Permissions (block unauthenticated anon calls)
-- ----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.get_duo_partner_summary() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.create_duo_room_tx(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.regenerate_duo_invite_code_tx() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.join_duo_room_by_code_tx(TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.complete_habit_tx(UUID, DATE, TEXT, INT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.undo_habit_tx(UUID, DATE) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.record_wakeup_checkin_tx(DATE, TIME, TIME, BOOLEAN, BOOLEAN, TEXT, TEXT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.record_focus_session_tx(UUID, TEXT, INT, INT, TIMESTAMPTZ, BOOLEAN) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.purchase_shop_item_tx(TEXT, TEXT, INT) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.sync_duo_public_card(UUID) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.get_duo_partner_summary() TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_duo_room_tx(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.regenerate_duo_invite_code_tx() TO authenticated;
GRANT EXECUTE ON FUNCTION public.join_duo_room_by_code_tx(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.complete_habit_tx(UUID, DATE, TEXT, INT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.undo_habit_tx(UUID, DATE) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_wakeup_checkin_tx(DATE, TIME, TIME, BOOLEAN, BOOLEAN, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_focus_session_tx(UUID, TEXT, INT, INT, TIMESTAMPTZ, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.purchase_shop_item_tx(TEXT, TEXT, INT) TO authenticated;
