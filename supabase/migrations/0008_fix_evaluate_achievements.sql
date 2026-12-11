-- ============================================================================
-- DUO — Rise Together: Migration 0008 — Fix evaluate_my_achievements_tx ambiguity
-- ============================================================================
-- Resolves PL/pgSQL OUT variable collision between RETURNS TABLE(achievement_id ...)
-- and ON CONFLICT (user_id, achievement_id) using #variable_conflict use_column.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.evaluate_my_achievements_tx()
RETURNS TABLE(achievement_id TEXT, achievement_name TEXT, xp_reward INT, coin_reward INT) AS $$
#variable_conflict use_column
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
