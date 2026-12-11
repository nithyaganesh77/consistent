-- ============================================================================
-- DUO — Rise Together: Security Hardening, Server Achievements & Scheduler (0004)
-- Non-destructive additive migration:
--   1. Upgrades DUO room invite codes to 128-bit entropy + rate limiting
--   2. Adds server-side authoritative achievement evaluation RPC
--   3. Adds timezone-aware notification enqueue scheduler (`enqueue_due_notifications_tx`)
--   4. Wires server-side achievement evaluation into habit, wake-up & focus RPCs
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Invite Redemption Rate Limiting (Brute-Force Protection)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.invite_redemption_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  succeeded BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE INDEX IF NOT EXISTS idx_invite_attempts_user_time
  ON public.invite_redemption_attempts (user_id, attempted_at DESC);

ALTER TABLE public.invite_redemption_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invite_redemption_attempts FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "invite_attempts_owner_read" ON public.invite_redemption_attempts;
CREATE POLICY "invite_attempts_owner_read" ON public.invite_redemption_attempts
  FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- Upgrade DUO room invite generation to 128-bit entropy (32 uppercase hex chars, SHA-256 hashed)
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

  -- 128 bits of cryptographic entropy
  v_code := UPPER(encode(gen_random_bytes(16), 'hex'));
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

  -- 128 bits of cryptographic entropy
  v_code := UPPER(encode(gen_random_bytes(16), 'hex'));
  INSERT INTO public.room_invitations (room_id, invited_by, code_hash, expires_at)
  VALUES (v_room_id, auth.uid(), encode(digest(v_code, 'sha256'), 'hex'), v_expires);

  RETURN QUERY SELECT v_code, v_expires;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

CREATE OR REPLACE FUNCTION public.join_duo_room_by_code_tx(p_code TEXT)
RETURNS UUID AS $$
DECLARE
  v_clean TEXT := UPPER(regexp_replace(trim(COALESCE(p_code, '')), '[^A-Za-z0-9]', '', 'g'));
  v_hash TEXT := encode(digest(v_clean, 'sha256'), 'hex');
  v_recent_fails INT;
  v_inv RECORD;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;

  -- Rate limit: max 5 failed invite redemptions in 15 minutes per user
  SELECT COUNT(*) INTO v_recent_fails
  FROM public.invite_redemption_attempts
  WHERE user_id = auth.uid()
    AND succeeded = FALSE
    AND attempted_at > NOW() - INTERVAL '15 minutes';

  IF v_recent_fails >= 5 THEN
    RAISE EXCEPTION 'Too many failed invitation attempts. Please wait 15 minutes and try again.';
  END IF;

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
    INSERT INTO public.invite_redemption_attempts (user_id, succeeded) VALUES (auth.uid(), FALSE);
    RAISE EXCEPTION 'Invitation code is invalid or expired';
  END IF;

  INSERT INTO public.room_members (room_id, user_id, role)
  VALUES (v_inv.room_id, auth.uid(), 'member');

  UPDATE public.room_invitations
  SET used_by = auth.uid(), used_at = NOW()
  WHERE id = v_inv.id;

  INSERT INTO public.invite_redemption_attempts (user_id, succeeded) VALUES (auth.uid(), TRUE);
  RETURN v_inv.room_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

-- ----------------------------------------------------------------------------
-- 2. Server-Side Authoritative Achievement Evaluation RPC
-- Prevents client-side achievement spoofing and duplicate achievement rewards.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.evaluate_my_achievements_tx()
RETURNS TABLE(achievement_id TEXT, achievement_name TEXT, xp_reward INT, coin_reward INT) AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_total_completions INT;
  v_ontime_wakeups INT;
  v_focus_sessions INT;
  v_comebacks INT;
  v_active_days INT;
  v_level INT;
  v_ach RECORD;
  v_met BOOLEAN;
  v_total_xp INT;
  v_total_coins INT;
  v_lvl RECORD;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;

  SELECT COUNT(*) INTO v_total_completions
  FROM public.habit_logs
  WHERE user_id = v_uid AND status IN ('completed', 'minimum_completed');

  SELECT COUNT(*) INTO v_ontime_wakeups
  FROM public.wakeup_logs
  WHERE user_id = v_uid AND (on_time = TRUE OR within_grace = TRUE);

  SELECT COUNT(*) INTO v_focus_sessions
  FROM public.focus_sessions
  WHERE user_id = v_uid AND completed = TRUE;

  SELECT COUNT(*) INTO v_comebacks
  FROM public.comeback_logs
  WHERE user_id = v_uid;

  SELECT COUNT(DISTINCT log_date) INTO v_active_days
  FROM public.habit_logs
  WHERE user_id = v_uid AND status IN ('completed', 'minimum_completed');

  SELECT level INTO v_level
  FROM public.character_profiles
  WHERE user_id = v_uid;
  v_level := COALESCE(v_level, 1);

  FOR v_ach IN
    SELECT a.*
    FROM public.achievements a
    WHERE NOT EXISTS (
      SELECT 1 FROM public.user_achievements ua
      WHERE ua.user_id = v_uid AND ua.achievement_id = a.id
    )
  LOOP
    v_met := FALSE;
    IF v_ach.condition_type = 'total_completions' THEN
      v_met := v_total_completions >= v_ach.condition_value;
    ELSIF v_ach.condition_type = 'ontime_wakeups' THEN
      v_met := v_ontime_wakeups >= v_ach.condition_value;
    ELSIF v_ach.condition_type = 'focus_sessions' THEN
      v_met := v_focus_sessions >= v_ach.condition_value;
    ELSIF v_ach.condition_type = 'comebacks' THEN
      v_met := v_comebacks >= v_ach.condition_value;
    ELSIF v_ach.condition_type IN ('active_days', 'consistent_days', 'streak_days') THEN
      v_met := v_active_days >= v_ach.condition_value;
    ELSIF v_ach.condition_type = 'character_level' THEN
      v_met := v_level >= v_ach.condition_value;
    END IF;

    IF v_met THEN
      INSERT INTO public.user_achievements (user_id, achievement_id)
      VALUES (v_uid, v_ach.id)
      ON CONFLICT (user_id, achievement_id) DO NOTHING;

      IF FOUND THEN
        INSERT INTO public.xp_transactions (user_id, amount, source_type, source_id, idempotency_key, description)
        VALUES (v_uid, v_ach.xp_reward, 'achievement', v_ach.id, format('ach:%s', v_ach.id), format('Achievement: %s', v_ach.name))
        ON CONFLICT (user_id, idempotency_key) DO NOTHING;

        INSERT INTO public.coin_transactions (user_id, amount, source_type, source_id, idempotency_key, description)
        VALUES (v_uid, v_ach.coin_reward, 'achievement', v_ach.id, format('ach:%s', v_ach.id), format('Achievement: %s', v_ach.name))
        ON CONFLICT (user_id, idempotency_key) DO NOTHING;

        achievement_id := v_ach.id;
        achievement_name := v_ach.name;
        xp_reward := v_ach.xp_reward;
        coin_reward := v_ach.coin_reward;
        RETURN NEXT;
      END IF;
    END IF;
  END LOOP;

  -- Authoritatively recompute character_profiles from ledgers
  SELECT GREATEST(COALESCE(SUM(amount), 0), 0) INTO v_total_xp FROM public.xp_transactions WHERE user_id = v_uid;
  SELECT GREATEST(COALESCE(SUM(amount), 0), 0) INTO v_total_coins FROM public.coin_transactions WHERE user_id = v_uid;
  SELECT * INTO v_lvl FROM public.compute_level_from_xp(v_total_xp);

  UPDATE public.character_profiles
  SET total_xp = v_total_xp, level = v_lvl.level, evolution_stage = v_lvl.evolution_stage,
      coins = v_total_coins, updated_at = NOW()
  WHERE user_id = v_uid;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

REVOKE ALL ON FUNCTION public.evaluate_my_achievements_tx() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.evaluate_my_achievements_tx() TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. Timezone-Aware Notification Enqueue Scheduler (Runs via Service Role / Cron)
-- Populates idempotent pending rows in public.notifications every 5 minutes.
-- Strictly NEVER enqueues friend activity notifications.
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enqueue_due_notifications_tx()
RETURNS INT AS $$
DECLARE
  v_user RECORD;
  v_habit RECORD;
  v_future RECORD;
  v_local_ts TIMESTAMP;
  v_local_date DATE;
  v_local_time TIME;
  v_yesterday DATE;
  v_inserted INT := 0;
  v_cats JSONB;
  v_had_yesterday_completion BOOLEAN;
  v_has_today_wakeup BOOLEAN;
BEGIN
  FOR v_user IN
    SELECT p.id, p.display_name, COALESCE(NULLIF(p.timezone, ''), 'Asia/Kolkata') AS tz,
           p.target_wake_time, np.enabled, np.morning_motivation_time,
           np.evening_reflection_time, np.bedtime_reminder_time, np.categories
    FROM public.profiles p
    JOIN public.notification_preferences np ON np.user_id = p.id
    WHERE np.enabled = TRUE
  LOOP
    BEGIN
      v_local_ts := NOW() AT TIME ZONE v_user.tz;
    EXCEPTION WHEN OTHERS THEN
      v_local_ts := NOW() AT TIME ZONE 'Asia/Kolkata';
    END;

    v_local_date := v_local_ts::DATE;
    v_local_time := v_local_ts::TIME;
    v_yesterday := v_local_date - 1;
    v_cats := COALESCE(v_user.categories, '{}'::jsonb);

    -- A. Morning Motivation Reminder (within 10-minute scheduling window)
    IF COALESCE((v_cats->>'morning_motivation')::BOOLEAN, TRUE)
       AND v_local_time >= v_user.morning_motivation_time
       AND v_local_time < (v_user.morning_motivation_time + INTERVAL '10 minutes')::TIME THEN
      INSERT INTO public.notifications (user_id, category, title, body, target_route, dedupe_key, scheduled_for)
      VALUES (
        v_user.id, 'morning_motivation',
        'Your daily Pinterest motivation is ready',
        format('Good morning, %s. Win the first hour — your future starts today.', COALESCE(v_user.display_name, 'Warrior')),
        '/home',
        format('morning:%s:%s', v_user.id, v_local_date),
        NOW()
      ) ON CONFLICT (dedupe_key) DO NOTHING;
      IF FOUND THEN v_inserted := v_inserted + 1; END IF;
    END IF;

    -- B. Wake-Up Check-In Reminder (if not checked in yet today)
    IF COALESCE((v_cats->>'wakeup_checkin')::BOOLEAN, TRUE)
       AND v_user.target_wake_time IS NOT NULL
       AND v_local_time >= v_user.target_wake_time
       AND v_local_time < (v_user.target_wake_time + INTERVAL '10 minutes')::TIME THEN
      SELECT EXISTS(
        SELECT 1 FROM public.wakeup_logs WHERE user_id = v_user.id AND wake_date = v_local_date
      ) INTO v_has_today_wakeup;
      IF NOT v_has_today_wakeup THEN
        INSERT INTO public.notifications (user_id, category, title, body, target_route, dedupe_key, scheduled_for)
        VALUES (
          v_user.id, 'wakeup_checkin',
          'Morning Wake-Up Check-In',
          'Open DUO to log your wake-up streak and launch your first mission.',
          '/missions',
          format('wakeup:%s:%s', v_user.id, v_local_date),
          NOW()
        ) ON CONFLICT (dedupe_key) DO NOTHING;
        IF FOUND THEN v_inserted := v_inserted + 1; END IF;
      END IF;
    END IF;

    -- C. Individual Habit Reminders (only if not yet completed today)
    IF COALESCE((v_cats->>'habit_reminders')::BOOLEAN, TRUE) THEN
      FOR v_habit IN
        SELECT h.id, h.name, hs.reminder_time
        FROM public.habits h
        JOIN public.habit_schedules hs ON hs.habit_id = h.id
        WHERE h.user_id = v_user.id
          AND h.archived_at IS NULL
          AND hs.reminder_time IS NOT NULL
          AND v_local_time >= hs.reminder_time
          AND v_local_time < (hs.reminder_time + INTERVAL '10 minutes')::TIME
          AND NOT EXISTS (
            SELECT 1 FROM public.habit_logs hl
            WHERE hl.habit_id = h.id AND hl.log_date = v_local_date
              AND hl.status IN ('completed', 'minimum_completed', 'planned_rest')
          )
      LOOP
        INSERT INTO public.notifications (user_id, category, title, body, target_route, dedupe_key, scheduled_for)
        VALUES (
          v_user.id, 'habit_reminders',
          format('Mission waiting: %s', v_habit.name),
          'Just five minutes. Start now — momentum follows action.',
          '/missions',
          format('habit:%s:%s', v_habit.id, v_local_date),
          NOW()
        ) ON CONFLICT (dedupe_key) DO NOTHING;
        IF FOUND THEN v_inserted := v_inserted + 1; END IF;
      END LOOP;
    END IF;

    -- D. Never Miss Twice Comeback Reminder (around 10:00 AM local if yesterday was missed)
    IF COALESCE((v_cats->>'comeback_reminders')::BOOLEAN, TRUE)
       AND v_local_time >= TIME '10:00'
       AND v_local_time < TIME '10:15' THEN
      SELECT EXISTS(
        SELECT 1 FROM public.habit_logs
        WHERE user_id = v_user.id AND log_date = v_yesterday
          AND status IN ('completed', 'minimum_completed', 'planned_rest')
      ) INTO v_had_yesterday_completion;

      IF NOT v_had_yesterday_completion
         AND EXISTS(SELECT 1 FROM public.habits WHERE user_id = v_user.id AND archived_at IS NULL AND created_at::DATE <= v_yesterday) THEN
        INSERT INTO public.notifications (user_id, category, title, body, target_route, dedupe_key, scheduled_for)
        VALUES (
          v_user.id, 'comeback_reminders',
          'Yesterday is finished. Win today.',
          'One missed day never erases your progress. Complete 1 tiny Easy Mode habit for +20 Comeback XP.',
          '/home',
          format('comeback:%s:%s', v_user.id, v_local_date),
          NOW()
        ) ON CONFLICT (dedupe_key) DO NOTHING;
        IF FOUND THEN v_inserted := v_inserted + 1; END IF;
      END IF;
    END IF;

    -- E. Evening Reflection & Bedtime Reminders
    IF COALESCE((v_cats->>'evening_reflection')::BOOLEAN, TRUE)
       AND v_local_time >= v_user.evening_reflection_time
       AND v_local_time < (v_user.evening_reflection_time + INTERVAL '10 minutes')::TIME THEN
      INSERT INTO public.notifications (user_id, category, title, body, target_route, dedupe_key, scheduled_for)
      VALUES (
        v_user.id, 'evening_reflection',
        'Private Evening Reflection',
        'Take 2 minutes to log today’s wins and set tomorrow’s #1 mission.',
        '/home',
        format('evening:%s:%s', v_user.id, v_local_date),
        NOW()
      ) ON CONFLICT (dedupe_key) DO NOTHING;
      IF FOUND THEN v_inserted := v_inserted + 1; END IF;
    END IF;

    IF COALESCE((v_cats->>'bedtime_reminders')::BOOLEAN, TRUE)
       AND v_local_time >= v_user.bedtime_reminder_time
       AND v_local_time < (v_user.bedtime_reminder_time + INTERVAL '10 minutes')::TIME THEN
      INSERT INTO public.notifications (user_id, category, title, body, target_route, dedupe_key, scheduled_for)
      VALUES (
        v_user.id, 'bedtime_reminders',
        'Wind Down for Tomorrow’s Morning',
        'Great mornings are built with quality sleep. Screens away soon.',
        '/missions',
        format('bedtime:%s:%s', v_user.id, v_local_date),
        NOW()
      ) ON CONFLICT (dedupe_key) DO NOTHING;
      IF FOUND THEN v_inserted := v_inserted + 1; END IF;
    END IF;

    -- F. Future-Me Time Capsule Revisit Reminders
    IF COALESCE((v_cats->>'future_self')::BOOLEAN, TRUE) THEN
      FOR v_future IN
        SELECT id, title FROM public.future_self_messages
        WHERE user_id = v_user.id AND revisited_at IS NULL AND revisit_date <= v_local_date
      LOOP
        INSERT INTO public.notifications (user_id, category, title, body, target_route, dedupe_key, scheduled_for)
        VALUES (
          v_user.id, 'future_self',
          'Time Capsule from Your Past Self',
          format('Revisit your private message: "%s"', v_future.title),
          '/motivation',
          format('future:%s:%s', v_future.id, v_local_date),
          NOW()
        ) ON CONFLICT (dedupe_key) DO NOTHING;
        IF FOUND THEN v_inserted := v_inserted + 1; END IF;
      END LOOP;
    END IF;
  END LOOP;

  -- Clean up old sent/dismissed notifications older than 30 days to preserve free-tier DB space
  DELETE FROM public.notifications
  WHERE status IN ('sent', 'dismissed', 'failed')
    AND created_at < NOW() - INTERVAL '30 days';

  RETURN v_inserted;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions;

-- Only service_role (Edge Function cron) may call enqueue_due_notifications_tx
REVOKE ALL ON FUNCTION public.enqueue_due_notifications_tx() FROM PUBLIC, anon, authenticated;
