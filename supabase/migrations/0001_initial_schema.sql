-- ============================================================================
-- DUO — Rise Together: Initial PostgreSQL Schema Migration (0001)
-- Normalized, UTC-timestamped, privacy-first habit & personal growth schema
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- 1. Identity, Profiles, Settings & Privacy-First DUO Rooms
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL DEFAULT 'Warrior',
  avatar_url TEXT,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  discipline_why TEXT DEFAULT '',
  biggest_goal TEXT DEFAULT '',
  struggle_habits TEXT[] DEFAULT '{}',
  current_wake_time TIME DEFAULT '08:00',
  target_wake_time TIME DEFAULT '06:00',
  distractions TEXT[] DEFAULT '{}',
  dream_life TEXT DEFAULT '',
  poster_interests TEXT[] DEFAULT ARRAY['discipline', 'consistency', 'wake-up-early'],
  onboarding_completed BOOLEAN NOT NULL DEFAULT FALSE,
  easy_mode_active BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.user_settings (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  theme TEXT NOT NULL DEFAULT 'dark' CHECK (theme IN ('dark', 'light')),
  reduced_motion BOOLEAN NOT NULL DEFAULT FALSE,
  disable_external_embeds BOOLEAN NOT NULL DEFAULT FALSE,
  storage_budget_mb INT NOT NULL DEFAULT 500 CHECK (storage_budget_mb BETWEEN 50 AND 1000),
  grace_period_minutes INT NOT NULL DEFAULT 15 CHECK (grace_period_minutes BETWEEN 0 AND 60),
  bedtime_target TIME NOT NULL DEFAULT '22:30',
  active_shop_theme TEXT NOT NULL DEFAULT 'obsidian-emerald',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.duo_rooms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL DEFAULT 'Our DUO Sanctuary',
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  max_members INT NOT NULL DEFAULT 2 CHECK (max_members = 2),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.room_members (
  room_id UUID NOT NULL REFERENCES public.duo_rooms(id) ON DELETE CASCADE,
  user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'member')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (room_id, user_id)
);

CREATE OR REPLACE FUNCTION public.enforce_duo_room_max_two()
RETURNS TRIGGER AS $$
BEGIN
  IF (SELECT COUNT(*) FROM public.room_members WHERE room_id = NEW.room_id) >= 2 THEN
    RAISE EXCEPTION 'DUO rooms are strictly limited to 2 members';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_enforce_duo_room_max_two ON public.room_members;
CREATE TRIGGER trg_enforce_duo_room_max_two
  BEFORE INSERT ON public.room_members
  FOR EACH ROW EXECUTE FUNCTION public.enforce_duo_room_max_two();

CREATE TABLE IF NOT EXISTS public.room_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id UUID NOT NULL REFERENCES public.duo_rooms(id) ON DELETE CASCADE,
  invited_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  used_at TIMESTAMPTZ,
  revoked BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Strictly NO friend activity/habit/wake-up/online sharing toggles exist here.
CREATE TABLE IF NOT EXISTS public.sharing_preferences (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  share_character_level BOOLEAN NOT NULL DEFAULT FALSE,
  share_challenge_progress BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Narrowly scoped projection table used for authorized Realtime updates inside a DUO room.
-- Maintained exclusively by database triggers; contains ZERO private habit, wake-up, or presence data.
CREATE TABLE IF NOT EXISTS public.duo_public_cards (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  room_id UUID NOT NULL REFERENCES public.duo_rooms(id) ON DELETE CASCADE,
  character_name TEXT NOT NULL DEFAULT 'Kairo',
  character_style TEXT NOT NULL DEFAULT 'cyberpunk_hero',
  customization JSONB NOT NULL DEFAULT '{}'::jsonb,
  shared_level INT,
  shared_evolution_stage TEXT,
  shared_challenge_percent NUMERIC(5,2),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Automatic updated_at trigger helper
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at := NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ----------------------------------------------------------------------------
-- 2. Habits, Schedules, Version History, Logs, Wake-Up & Routines
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.habits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 120),
  icon TEXT NOT NULL DEFAULT 'flame',
  color TEXT NOT NULL DEFAULT '#10b981',
  description TEXT DEFAULT '',
  habit_type TEXT NOT NULL DEFAULT 'boolean' CHECK (habit_type IN ('boolean', 'quantity', 'duration', 'time')),
  target_value INT DEFAULT 1 CHECK (target_value >= 0),
  target_unit TEXT DEFAULT 'times',
  difficulty TEXT NOT NULL DEFAULT 'normal' CHECK (difficulty IN ('normal', 'important', 'hard')),
  xp_reward INT NOT NULL DEFAULT 10 CHECK (xp_reward BETWEEN 5 AND 50),
  personal_reason TEXT DEFAULT '',
  poster_category TEXT NOT NULL DEFAULT 'discipline',
  minimum_version TEXT DEFAULT '',
  is_priority BOOLEAN NOT NULL DEFAULT FALSE,
  sort_order INT NOT NULL DEFAULT 0,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.habit_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  habit_id UUID NOT NULL UNIQUE REFERENCES public.habits(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  frequency_type TEXT NOT NULL DEFAULT 'daily' CHECK (frequency_type IN ('daily', 'weekdays', 'weekly_target', 'once')),
  weekdays SMALLINT[] DEFAULT ARRAY[0,1,2,3,4,5,6],
  weekly_target_count INT DEFAULT 7 CHECK (weekly_target_count BETWEEN 1 AND 7),
  target_time TIME,
  reminder_time TIME,
  routine_slot TEXT NOT NULL DEFAULT 'anytime' CHECK (routine_slot IN ('morning', 'afternoon', 'evening', 'anytime')),
  planned_rest_days SMALLINT[] DEFAULT '{}',
  effective_from DATE NOT NULL DEFAULT CURRENT_DATE,
  effective_to DATE
);

CREATE TABLE IF NOT EXISTS public.habit_schedule_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  habit_id UUID NOT NULL REFERENCES public.habits(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  version_number INT NOT NULL DEFAULT 1,
  schedule_snapshot JSONB NOT NULL,
  valid_from DATE NOT NULL,
  valid_until DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.habit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  habit_id UUID NOT NULL REFERENCES public.habits(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  log_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'in_progress', 'completed', 'minimum_completed', 'missed', 'planned_rest')
  ),
  actual_value INT DEFAULT 0,
  xp_awarded INT NOT NULL DEFAULT 0,
  completed_at TIMESTAMPTZ,
  notes TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (habit_id, log_date)
);

CREATE TABLE IF NOT EXISTS public.wakeup_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  wake_date DATE NOT NULL,
  target_wake_time TIME NOT NULL,
  actual_checkin_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  self_reported_wake_time TIME,
  on_time BOOLEAN NOT NULL DEFAULT FALSE,
  within_grace BOOLEAN NOT NULL DEFAULT FALSE,
  photo_storage_path TEXT,
  xp_awarded INT NOT NULL DEFAULT 0,
  notes TEXT DEFAULT '',
  UNIQUE (user_id, wake_date)
);

CREATE TABLE IF NOT EXISTS public.sleep_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  sleep_date DATE NOT NULL,
  bedtime_at TIMESTAMPTZ,
  wake_at TIMESTAMPTZ,
  duration_minutes INT CHECK (duration_minutes BETWEEN 0 AND 1440),
  quality_rating SMALLINT CHECK (quality_rating BETWEEN 1 AND 5),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, sleep_date)
);

CREATE TABLE IF NOT EXISTS public.routines (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  routine_type TEXT NOT NULL CHECK (routine_type IN ('morning', 'evening', 'custom')),
  scheduled_time TIME,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.routine_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  routine_id UUID NOT NULL REFERENCES public.routines(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  habit_id UUID REFERENCES public.habits(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  duration_minutes INT DEFAULT 5
);

-- ----------------------------------------------------------------------------
-- 3. Animated Characters, Economy, XP Ledger & Achievements
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.character_profiles (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  character_name TEXT NOT NULL DEFAULT 'Kairo',
  style TEXT NOT NULL DEFAULT 'cyberpunk_hero' CHECK (
    style IN (
      'robot_warrior', 'samurai', 'ninja', 'futuristic_soldier',
      'cyberpunk_hero', 'space_explorer', 'anime_adventurer'
    )
  ),
  level INT NOT NULL DEFAULT 1 CHECK (level >= 1),
  total_xp INT NOT NULL DEFAULT 0 CHECK (total_xp >= 0),
  coins INT NOT NULL DEFAULT 0 CHECK (coins >= 0),
  evolution_stage TEXT NOT NULL DEFAULT 'Beginner',
  customization JSONB NOT NULL DEFAULT '{
    "primaryColor": "#10b981",
    "accentColor": "#a855f7",
    "hairstyle": "spiky",
    "outfit": "starter-cloak",
    "armor": "none",
    "helmet": "none",
    "accessory": "none",
    "background": "cyber-grid",
    "energyEffect": "none",
    "pose": "confident"
  }'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.character_inventory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL,
  item_category TEXT NOT NULL,
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  equipped BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (user_id, item_id)
);

CREATE TABLE IF NOT EXISTS public.xp_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount INT NOT NULL,
  source_type TEXT NOT NULL,
  source_id TEXT,
  idempotency_key TEXT NOT NULL,
  description TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS public.coin_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount INT NOT NULL,
  source_type TEXT NOT NULL,
  source_id TEXT,
  idempotency_key TEXT NOT NULL,
  description TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS public.achievements (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  icon TEXT NOT NULL,
  condition_type TEXT NOT NULL,
  condition_value INT NOT NULL,
  xp_reward INT NOT NULL DEFAULT 25,
  coin_reward INT NOT NULL DEFAULT 15
);

CREATE TABLE IF NOT EXISTS public.user_achievements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  achievement_id TEXT NOT NULL REFERENCES public.achievements(id) ON DELETE CASCADE,
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, achievement_id)
);

CREATE TABLE IF NOT EXISTS public.personal_rewards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  cost_coins INT NOT NULL DEFAULT 100 CHECK (cost_coins >= 0),
  milestone_description TEXT DEFAULT '',
  redeemed_count INT NOT NULL DEFAULT 0,
  last_redeemed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 4. Pinterest Motivation, Vault & Vision Board
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.poster_categories (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  pinterest_search_query TEXT NOT NULL,
  sort_order INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.pinterest_pins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  pin_url TEXT NOT NULL,
  pin_id TEXT NOT NULL,
  title TEXT DEFAULT '',
  category_slug TEXT NOT NULL DEFAULT 'discipline',
  collection_name TEXT DEFAULT 'General',
  linked_habit_id UUID REFERENCES public.habits(id) ON DELETE SET NULL,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, pin_url)
);

CREATE TABLE IF NOT EXISTS public.pinterest_boards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  board_url TEXT NOT NULL,
  title TEXT NOT NULL,
  category_slug TEXT NOT NULL DEFAULT 'discipline',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, board_url)
);

CREATE TABLE IF NOT EXISTS public.poster_favorites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  poster_type TEXT NOT NULL CHECK (poster_type IN ('pin', 'offline_card', 'vault_item')),
  poster_ref_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, poster_type, poster_ref_id)
);

CREATE TABLE IF NOT EXISTS public.poster_display_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  poster_type TEXT NOT NULL,
  poster_ref_id TEXT NOT NULL,
  category_slug TEXT NOT NULL,
  context_reason TEXT DEFAULT '',
  displayed_on DATE NOT NULL DEFAULT CURRENT_DATE,
  displayed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.motivation_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#a855f7',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.motivation_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL CHECK (
    item_type IN ('pinterest_pin', 'pinterest_board', 'photo', 'video_link', 'youtube', 'voice', 'quote')
  ),
  title TEXT NOT NULL,
  content_text TEXT DEFAULT '',
  external_url TEXT,
  storage_path TEXT,
  category_slug TEXT NOT NULL DEFAULT 'discipline',
  collection_name TEXT DEFAULT 'My Vault',
  linked_habit_id UUID REFERENCES public.habits(id) ON DELETE SET NULL,
  is_favorite BOOLEAN NOT NULL DEFAULT FALSE,
  file_size_bytes BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.vision_boards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT 'My Vision Board',
  description TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.vision_board_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  board_id UUID NOT NULL REFERENCES public.vision_boards(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category TEXT NOT NULL DEFAULT 'dream-career',
  item_type TEXT NOT NULL CHECK (item_type IN ('pinterest_pin', 'upload', 'quote')),
  title TEXT NOT NULL,
  caption TEXT DEFAULT '',
  external_url TEXT,
  storage_path TEXT,
  target_date DATE,
  milestones JSONB NOT NULL DEFAULT '[]'::jsonb,
  progress_percent INT NOT NULL DEFAULT 0 CHECK (progress_percent BETWEEN 0 AND 100),
  sort_order INT NOT NULL DEFAULT 0,
  show_in_morning BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 5. Challenges, Focus, Future Me, Commitments, Plans, Reflections & Comebacks
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.challenges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  duo_room_id UUID REFERENCES public.duo_rooms(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  description TEXT DEFAULT '',
  duration_days INT NOT NULL CHECK (duration_days BETWEEN 1 AND 365),
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  personal_goals TEXT[] DEFAULT '{}',
  daily_mission_ids UUID[] DEFAULT '{}',
  milestone_rewards JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed', 'abandoned')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.challenge_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  challenge_id UUID NOT NULL REFERENCES public.challenges(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  completed_days INT NOT NULL DEFAULT 0,
  progress_percent NUMERIC(5,2) NOT NULL DEFAULT 0,
  certificate_issued_at TIMESTAMPTZ,
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (challenge_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.focus_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  habit_id UUID REFERENCES public.habits(id) ON DELETE SET NULL,
  mode TEXT NOT NULL DEFAULT 'pomodoro_25' CHECK (
    mode IN ('pomodoro_25', 'deep_50', 'custom', 'rescue_2', 'rescue_5')
  ),
  planned_minutes INT NOT NULL CHECK (planned_minutes BETWEEN 1 AND 240),
  actual_minutes INT NOT NULL DEFAULT 0,
  started_at TIMESTAMPTZ NOT NULL,
  ended_at TIMESTAMPTZ,
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  xp_awarded INT NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.future_self_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  prompt_key TEXT DEFAULT 'custom',
  title TEXT NOT NULL,
  body_text TEXT DEFAULT '',
  media_type TEXT NOT NULL DEFAULT 'letter' CHECK (media_type IN ('letter', 'voice', 'video_link', 'photo')),
  storage_path TEXT,
  external_url TEXT,
  revisit_after_days INT NOT NULL DEFAULT 30 CHECK (revisit_after_days IN (7, 30, 90, 180, 365)),
  revisit_date DATE NOT NULL,
  revisited_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.personal_commitments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  statement TEXT NOT NULL,
  priority_habits TEXT[] DEFAULT '{}',
  personal_reasons TEXT[] DEFAULT '{}',
  start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  duration_days INT NOT NULL DEFAULT 30,
  completion_reward TEXT DEFAULT '',
  show_in_morning BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.daily_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  plan_date DATE NOT NULL,
  top_three_goals TEXT[] DEFAULT '{}',
  morning_routine_completed_at TIMESTAMPTZ,
  notes TEXT DEFAULT '',
  UNIQUE (user_id, plan_date)
);

CREATE TABLE IF NOT EXISTS public.daily_reflections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reflection_date DATE NOT NULL,
  accomplished TEXT DEFAULT '',
  obstacles TEXT DEFAULT '',
  proud_of TEXT DEFAULT '',
  improve_tomorrow TEXT DEFAULT '',
  tomorrow_top_task TEXT DEFAULT '',
  energy_rating SMALLINT CHECK (energy_rating BETWEEN 1 AND 5),
  focus_rating SMALLINT CHECK (focus_rating BETWEEN 1 AND 5),
  mood_rating SMALLINT CHECK (mood_rating BETWEEN 1 AND 5),
  satisfaction_rating SMALLINT CHECK (satisfaction_rating BETWEEN 1 AND 5),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, reflection_date)
);

CREATE TABLE IF NOT EXISTS public.comeback_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  missed_date DATE NOT NULL,
  comeback_date DATE NOT NULL,
  recovery_days INT NOT NULL DEFAULT 1,
  comeback_habit_id UUID REFERENCES public.habits(id) ON DELETE SET NULL,
  xp_awarded INT NOT NULL DEFAULT 20,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, comeback_date)
);

-- ----------------------------------------------------------------------------
-- 6. Notifications & Web Push
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.notification_preferences (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  morning_motivation_time TIME NOT NULL DEFAULT '06:30',
  evening_reflection_time TIME NOT NULL DEFAULT '21:30',
  bedtime_reminder_time TIME NOT NULL DEFAULT '22:15',
  quiet_hours_start TIME NOT NULL DEFAULT '23:00',
  quiet_hours_end TIME NOT NULL DEFAULT '05:30',
  categories JSONB NOT NULL DEFAULT '{
    "morning_motivation": true,
    "wakeup_checkin": true,
    "habit_reminders": true,
    "comeback_reminders": true,
    "bedtime_reminders": true,
    "evening_reflection": true,
    "future_self": true,
    "challenge_milestones": true,
    "weekly_summary": true
  }'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  target_route TEXT NOT NULL DEFAULT '/home',
  dedupe_key TEXT NOT NULL UNIQUE,
  scheduled_for TIMESTAMPTZ NOT NULL,
  sent_at TIMESTAMPTZ,
  read_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'sent', 'failed', 'dismissed', 'snoozed')
  ),
  retry_count INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 7. Performance Indexes
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_habits_user_active ON public.habits (user_id, sort_order) WHERE archived_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_habit_logs_user_date ON public.habit_logs (user_id, log_date DESC);
CREATE INDEX IF NOT EXISTS idx_wakeup_logs_user_date ON public.wakeup_logs (user_id, wake_date DESC);
CREATE INDEX IF NOT EXISTS idx_xp_tx_user_created ON public.xp_transactions (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_focus_user_started ON public.focus_sessions (user_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_poster_history_user_date ON public.poster_display_history (user_id, displayed_on DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_pending ON public.notifications (status, scheduled_for) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_room_members_room ON public.room_members (room_id);
CREATE INDEX IF NOT EXISTS idx_room_invitations_expires ON public.room_invitations (room_id, expires_at) WHERE revoked = FALSE AND used_by IS NULL;
CREATE INDEX IF NOT EXISTS idx_duo_public_cards_room ON public.duo_public_cards (room_id);
CREATE INDEX IF NOT EXISTS idx_motivation_items_user_cat ON public.motivation_items (user_id, category_slug, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_vision_board_items_board ON public.vision_board_items (board_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_challenges_room ON public.challenges (duo_room_id) WHERE duo_room_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_future_messages_revisit ON public.future_self_messages (user_id, revisit_date) WHERE revisited_at IS NULL;

-- Attach updated_at triggers to mutable tables
DO $$
DECLARE
  tbl TEXT;
  mutable_tables TEXT[] := ARRAY[
    'profiles', 'user_settings', 'sharing_preferences', 'habits', 'habit_logs',
    'character_profiles', 'personal_commitments', 'notification_preferences', 'push_subscriptions'
  ];
BEGIN
  FOREACH tbl IN ARRAY mutable_tables LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%s_updated_at ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_%s_updated_at BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();',
      tbl, tbl
    );
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 8. Seed Reference Data (Achievements & 18 Poster Categories)
-- ----------------------------------------------------------------------------
INSERT INTO public.poster_categories (id, slug, name, pinterest_search_query, sort_order) VALUES
  ('discipline', 'discipline', 'Discipline', 'discipline motivation quotes aesthetic poster', 1),
  ('consistency', 'consistency', 'Consistency', 'consistency quotes motivation minimalist poster', 2),
  ('wake-up-early', 'wake-up-early', 'Wake Up Early', 'wake up early morning routine motivation poster', 3),
  ('mental-toughness', 'mental-toughness', 'Mental Toughness', 'mental toughness mindset quotes poster', 4),
  ('stop-procrastinating', 'stop-procrastinating', 'Stop Procrastinating', 'stop procrastinating take action motivation poster', 5),
  ('study-motivation', 'study-motivation', 'Study Motivation', 'study motivation aesthetic desk quotes poster', 6),
  ('coding-motivation', 'coding-motivation', 'Coding Motivation', 'programming developer motivation mindset poster', 7),
  ('career-success', 'career-success', 'Career Success', 'career ambition success quotes aesthetic poster', 8),
  ('gym-fitness', 'gym-fitness', 'Gym & Fitness', 'gym fitness workout discipline motivation poster', 9),
  ('dream-lifestyle', 'dream-lifestyle', 'Dream Lifestyle', 'dream life luxury minimal vision board aesthetic', 10),
  ('financial-independence', 'financial-independence', 'Financial Independence', 'financial freedom wealth mindset quotes poster', 11),
  ('stoic-philosophy', 'stoic-philosophy', 'Stoic Philosophy', 'stoic philosophy marcus aurelius quotes poster', 12),
  ('self-improvement', 'self-improvement', 'Self-Improvement', 'self improvement personal growth quotes poster', 13),
  ('never-give-up', 'never-give-up', 'Never Give Up', 'never give up resilience motivation poster', 14),
  ('deep-work', 'deep-work', 'Deep Work', 'deep work focus productivity quotes poster', 15),
  ('future-self', 'future-self', 'Future Self', 'future self motivation quote aesthetic poster', 16),
  ('comeback-motivation', 'comeback-motivation', 'Comeback Motivation', 'comeback stronger start again motivation poster', 17),
  ('success-mindset', 'success-mindset', 'Success Mindset', 'success mindset daily habits quotes poster', 18)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.achievements (id, code, name, description, icon, condition_type, condition_value, xp_reward, coin_reward) VALUES
  ('first-step', 'first-step', 'First Step', 'Complete your very first habit.', 'footprints', 'total_completions', 1, 20, 15),
  ('early-bird', 'early-bird', 'Early Bird', 'Check in on time for your wake-up target.', 'sunrise', 'ontime_wakeups', 1, 25, 20),
  ('three-day-warrior', 'three-day-warrior', 'Three-Day Warrior', 'Break past the 3-day drop-off barrier.', 'flame', 'streak_days', 3, 40, 30),
  ('seven-day-champion', 'seven-day-champion', 'Seven-Day Champion', 'Stay consistent for 7 consecutive days.', 'trophy', 'streak_days', 7, 75, 50),
  ('thirty-day-legend', 'thirty-day-legend', 'Thirty-Day Legend', 'Build a 30-day consistency streak.', 'crown', 'streak_days', 30, 150, 100),
  ('comeback-king', 'comeback-king', 'Comeback King', 'Return strong after a missed day.', 'rotate-ccw', 'comebacks', 1, 35, 25),
  ('never-miss-twice', 'never-miss-twice', 'Never Miss Twice', 'Complete 5 successful comebacks.', 'shield', 'comebacks', 5, 80, 60),
  ('focus-master', 'focus-master', 'Focus Master', 'Complete 10 distraction-free focus sessions.', 'timer', 'focus_sessions', 10, 60, 45),
  ('morning-warrior', 'morning-warrior', 'Morning Warrior', 'Hit your wake-up target 7 times.', 'sun', 'ontime_wakeups', 7, 75, 50),
  ('perfect-week', 'perfect-week', 'Perfect Week', 'Complete 100% of eligible habits for 7 days.', 'sparkles', 'perfect_days', 7, 100, 75),
  ('hundred-habits', 'hundred-habits', 'Hundred Habits Completed', 'Complete 100 total habits.', 'award', 'total_completions', 100, 120, 90),
  ('thousand-habits', 'thousand-habits', 'Thousand Habits Completed', 'Complete 1,000 total habits.', 'gem', 'total_completions', 1000, 400, 300),
  ('consistency-champion', 'consistency-champion', 'Consistency Champion', 'Achieve 80%+ consistency over 30 days.', 'target', 'consistent_days', 24, 120, 80),
  ('discipline-master', 'discipline-master', 'Discipline Master', 'Reach Character Evolution: Discipline Master.', 'swords', 'character_level', 21, 150, 120),
  ('level-10-warrior', 'level-10-warrior', 'Level 10 Warrior', 'Reach Character Level 10.', 'zap', 'character_level', 10, 75, 60),
  ('level-50-legend', 'level-50-legend', 'Level 50 Legend', 'Reach Character Level 50.', 'star', 'character_level', 50, 250, 200),
  ('one-year-transformation', 'one-year-transformation', 'One-Year Transformation', 'Complete 365 days of showing up.', 'mountain', 'active_days', 365, 500, 400)
ON CONFLICT (id) DO NOTHING;
