# DUO — Rise Together: Database Schema

All timestamps are stored as `TIMESTAMPTZ` in UTC. Personal habit dates (`log_date`, `wake_date`, `plan_date`) are stored as `DATE` computed in the user's configured IANA timezone (default `Asia/Kolkata`) to ensure accurate midnight boundaries regardless of travel or DST.

## 1. Entity Relationship Overview

### Identity, Profiles & Privacy-First DUO Rooms
1. **`profiles`** (`id UUID PK -> auth.users`, `display_name`, `avatar_url`, `timezone DEFAULT 'Asia/Kolkata'`, `discipline_why`, `biggest_goal`, `struggle_habits TEXT[]`, `current_wake_time TIME`, `target_wake_time TIME`, `distractions TEXT[]`, `dream_life`, `poster_interests TEXT[]`, `onboarding_completed BOOLEAN`, `easy_mode_active BOOLEAN`, `created_at`, `updated_at`)
2. **`user_settings`** (`user_id UUID PK -> profiles`, `theme TEXT DEFAULT 'dark'`, `reduced_motion BOOLEAN DEFAULT false`, `disable_external_embeds BOOLEAN DEFAULT false`, `storage_budget_mb INT DEFAULT 500`, `grace_period_minutes INT DEFAULT 15`, `bedtime_target TIME DEFAULT '22:30'`, `created_at`, `updated_at`)
3. **`duo_rooms`** (`id UUID PK`, `name TEXT`, `created_by UUID -> profiles`, `max_members INT DEFAULT 2 CHECK (max_members = 2)`, `created_at`)
4. **`room_members`** (`room_id UUID -> duo_rooms`, `user_id UUID -> profiles UNIQUE`, `role TEXT`, `joined_at`, PK `(room_id, user_id)`) — `user_id UNIQUE` ensures a user belongs to at most one active DUO room, and a trigger enforces max 2 members per room.
5. **`room_invitations`** (`id UUID PK`, `room_id UUID -> duo_rooms`, `invited_by UUID -> profiles`, `code_hash TEXT UNIQUE`, `expires_at TIMESTAMPTZ`, `used_by UUID`, `used_at TIMESTAMPTZ`, `revoked BOOLEAN DEFAULT false`, `created_at`)
6. **`sharing_preferences`** (`user_id UUID PK -> profiles`, `share_character_level BOOLEAN DEFAULT false`, `share_challenge_progress BOOLEAN DEFAULT false`, `updated_at`) — Notice: **no** habit, wake-up, streak, or activity sharing flags exist by design.

### Habits, Routines & Wake-Up System
7. **`habits`** (`id UUID PK`, `user_id UUID -> profiles`, `name`, `icon`, `color`, `description`, `habit_type` (`boolean|quantity|duration|time`), `target_value INT`, `target_unit TEXT`, `difficulty` (`normal|important|hard`), `xp_reward INT`, `personal_reason`, `poster_category`, `minimum_version TEXT`, `is_priority BOOLEAN`, `sort_order INT`, `archived_at TIMESTAMPTZ`, `created_at`, `updated_at`)
8. **`habit_schedules`** (`id UUID PK`, `habit_id UUID -> habits`, `user_id UUID -> profiles`, `frequency_type` (`daily|weekdays|weekly_target|once`), `weekdays SMALLINT[]`, `weekly_target_count INT`, `target_time TIME`, `reminder_time TIME`, `routine_slot` (`morning|afternoon|evening|anytime`), `planned_rest_days SMALLINT[]`, `effective_from DATE`, `effective_to DATE`)
9. **`habit_schedule_versions`** (`id UUID PK`, `habit_id UUID -> habits`, `user_id UUID -> profiles`, `version_number INT`, `schedule_snapshot JSONB`, `valid_from DATE`, `valid_until DATE`, `created_at`) — preserves historical eligibility math when schedules change.
10. **`habit_logs`** (`id UUID PK`, `habit_id UUID -> habits`, `user_id UUID -> profiles`, `log_date DATE`, `status` (`pending|in_progress|completed|minimum_completed|missed|planned_rest`), `actual_value INT`, `xp_awarded INT DEFAULT 0`, `completed_at TIMESTAMPTZ`, `notes TEXT`, UNIQUE `(habit_id, log_date)`)
11. **`wakeup_logs`** (`id UUID PK`, `user_id UUID -> profiles`, `wake_date DATE`, `target_wake_time TIME`, `actual_checkin_at TIMESTAMPTZ NOT NULL`, `self_reported_wake_time TIME`, `on_time BOOLEAN`, `within_grace BOOLEAN`, `photo_storage_path TEXT`, `xp_awarded INT DEFAULT 0`, UNIQUE `(user_id, wake_date)`)
12. **`sleep_logs`** (`id UUID PK`, `user_id UUID -> profiles`, `sleep_date DATE`, `bedtime_at TIMESTAMPTZ`, `wake_at TIMESTAMPTZ`, `duration_minutes INT`, `quality_rating SMALLINT CHECK (1..5)`, UNIQUE `(user_id, sleep_date)`)
13. **`routines`** (`id UUID PK`, `user_id UUID -> profiles`, `name`, `routine_type` (`morning|evening|custom`), `scheduled_time TIME`, `is_active BOOLEAN`, `created_at`)
14. **`routine_items`** (`id UUID PK`, `routine_id UUID -> routines`, `user_id UUID -> profiles`, `habit_id UUID -> habits NULL`, `title`, `sort_order INT`, `duration_minutes INT`)

### Gamification, Characters, Economy & Achievements
15. **`character_profiles`** (`user_id UUID PK -> profiles`, `character_name`, `style` (`robot_warrior|samurai|ninja|futuristic_soldier|cyberpunk_hero|space_explorer|anime_adventurer`), `level INT DEFAULT 1`, `total_xp INT DEFAULT 0`, `coins INT DEFAULT 0`, `evolution_stage TEXT DEFAULT 'Beginner'`, `customization JSONB`, `updated_at`)
16. **`character_inventory`** (`id UUID PK`, `user_id UUID -> profiles`, `item_id TEXT`, `item_category TEXT`, `unlocked_at TIMESTAMPTZ`, `equipped BOOLEAN DEFAULT false`, UNIQUE `(user_id, item_id)`)
17. **`xp_transactions`** (`id UUID PK`, `user_id UUID -> profiles`, `amount INT NOT NULL`, `source_type TEXT`, `source_id TEXT`, `idempotency_key TEXT NOT NULL`, `description TEXT`, `created_at`, UNIQUE `(user_id, idempotency_key)`)
18. **`coin_transactions`** (`id UUID PK`, `user_id UUID -> profiles`, `amount INT NOT NULL`, `source_type TEXT`, `source_id TEXT`, `idempotency_key TEXT NOT NULL`, `description TEXT`, `created_at`, UNIQUE `(user_id, idempotency_key)`)
19. **`achievements`** (`id TEXT PK`, `code TEXT UNIQUE`, `name`, `description`, `icon`, `condition_type`, `condition_value INT`, `xp_reward INT`, `coin_reward INT`)
20. **`user_achievements`** (`id UUID PK`, `user_id UUID -> profiles`, `achievement_id TEXT -> achievements`, `unlocked_at TIMESTAMPTZ`, UNIQUE `(user_id, achievement_id)`)
21. **`personal_rewards`** (`id UUID PK`, `user_id UUID -> profiles`, `title`, `description`, `cost_coins INT`, `milestone_description`, `redeemed_count INT DEFAULT 0`, `last_redeemed_at TIMESTAMPTZ`, `created_at`)

### Pinterest Posters, Motivation Vault & Vision Board
22. **`poster_categories`** (`id TEXT PK`, `slug TEXT UNIQUE`, `name`, `pinterest_search_query`, `sort_order INT`)
23. **`pinterest_pins`** (`id UUID PK`, `user_id UUID -> profiles`, `pin_url TEXT NOT NULL`, `pin_id TEXT`, `title`, `category_slug TEXT`, `collection_name TEXT`, `linked_habit_id UUID -> habits NULL`, `is_available BOOLEAN DEFAULT true`, `created_at`)
24. **`pinterest_boards`** (`id UUID PK`, `user_id UUID -> profiles`, `board_url TEXT NOT NULL`, `title`, `category_slug TEXT`, `created_at`)
25. **`poster_favorites`** (`id UUID PK`, `user_id UUID -> profiles`, `poster_type` (`pin|offline_card|vault_item`), `poster_ref_id TEXT`, `created_at`, UNIQUE `(user_id, poster_type, poster_ref_id)`)
26. **`poster_display_history`** (`id UUID PK`, `user_id UUID -> profiles`, `poster_type`, `poster_ref_id TEXT`, `category_slug TEXT`, `context_reason TEXT`, `displayed_on DATE`, `displayed_at TIMESTAMPTZ`)
27. **`motivation_categories`** (`id UUID PK`, `user_id UUID -> profiles`, `name`, `color`, `created_at`)
28. **`motivation_items`** (`id UUID PK`, `user_id UUID -> profiles`, `item_type` (`pinterest_pin|pinterest_board|photo|video_link|youtube|voice|quote`), `title`, `content_text`, `external_url`, `storage_path`, `category_slug`, `collection_name`, `linked_habit_id UUID`, `is_favorite BOOLEAN DEFAULT false`, `file_size_bytes BIGINT DEFAULT 0`, `created_at`)
29. **`vision_boards`** (`id UUID PK`, `user_id UUID -> profiles`, `title`, `description`, `created_at`)
30. **`vision_board_items`** (`id UUID PK`, `board_id UUID -> vision_boards`, `user_id UUID -> profiles`, `category`, `item_type` (`pinterest_pin|upload|quote`), `title`, `caption`, `external_url`, `storage_path`, `target_date DATE`, `milestones JSONB`, `progress_percent INT DEFAULT 0`, `sort_order INT`, `show_in_morning BOOLEAN DEFAULT true`, `created_at`)

### Personal Growth, Challenges, Focus & Reflections
31. **`challenges`** (`id UUID PK`, `created_by UUID -> profiles`, `duo_room_id UUID -> duo_rooms NULL`, `name`, `description`, `duration_days INT`, `start_date DATE`, `end_date DATE`, `personal_goals TEXT[]`, `daily_mission_ids UUID[]`, `milestone_rewards JSONB`, `status` (`active|completed|abandoned`), `created_at`)
32. **`challenge_members`** (`id UUID PK`, `challenge_id UUID -> challenges`, `user_id UUID -> profiles`, `completed_days INT DEFAULT 0`, `progress_percent NUMERIC(5,2) DEFAULT 0`, `certificate_issued_at TIMESTAMPTZ`, `joined_at`, UNIQUE `(challenge_id, user_id)`)
33. **`focus_sessions`** (`id UUID PK`, `user_id UUID -> profiles`, `habit_id UUID -> habits NULL`, `mode` (`pomodoro_25|deep_50|custom|rescue_2|rescue_5`), `planned_minutes INT`, `actual_minutes INT`, `started_at TIMESTAMPTZ`, `ended_at TIMESTAMPTZ`, `completed BOOLEAN DEFAULT false`, `xp_awarded INT DEFAULT 0`)
34. **`future_self_messages`** (`id UUID PK`, `user_id UUID -> profiles`, `prompt_key TEXT`, `title`, `body_text`, `media_type` (`letter|voice|video_link|photo`), `storage_path`, `external_url`, `revisit_after_days INT`, `revisit_date DATE`, `revisited_at TIMESTAMPTZ`, `created_at`)
35. **`personal_commitments`** (`id UUID PK`, `user_id UUID -> profiles`, `statement TEXT NOT NULL`, `priority_habits TEXT[]`, `personal_reasons TEXT[]`, `start_date DATE`, `duration_days INT`, `completion_reward TEXT`, `show_in_morning BOOLEAN DEFAULT true`, `is_active BOOLEAN DEFAULT true`, `created_at`, `updated_at`)
36. **`daily_plans`** (`id UUID PK`, `user_id UUID -> profiles`, `plan_date DATE`, `top_three_goals TEXT[]`, `morning_routine_completed_at TIMESTAMPTZ`, `notes TEXT`, UNIQUE `(user_id, plan_date)`)
37. **`daily_reflections`** (`id UUID PK`, `user_id UUID -> profiles`, `reflection_date DATE`, `accomplished`, `obstacles`, `proud_of`, `improve_tomorrow`, `tomorrow_top_task`, `energy_rating SMALLINT`, `focus_rating SMALLINT`, `mood_rating SMALLINT`, `satisfaction_rating SMALLINT`, `created_at`, UNIQUE `(user_id, reflection_date)`)
38. **`comeback_logs`** (`id UUID PK`, `user_id UUID -> profiles`, `missed_date DATE`, `comeback_date DATE`, `recovery_days INT`, `comeback_habit_id UUID`, `xp_awarded INT DEFAULT 0`, `created_at`)

### Notifications & Web Push
39. **`notification_preferences`** (`user_id UUID PK -> profiles`, `enabled BOOLEAN DEFAULT true`, `morning_motivation_time TIME DEFAULT '06:30'`, `evening_reflection_time TIME DEFAULT '21:30'`, `bedtime_reminder_time TIME DEFAULT '22:15'`, `quiet_hours_start TIME DEFAULT '23:00'`, `quiet_hours_end TIME DEFAULT '05:30'`, `categories JSONB`, `updated_at`)
40. **`push_subscriptions`** (`id UUID PK`, `user_id UUID -> profiles`, `endpoint TEXT UNIQUE NOT NULL`, `p256dh TEXT NOT NULL`, `auth TEXT NOT NULL`, `user_agent TEXT`, `is_active BOOLEAN DEFAULT true`, `last_error TEXT`, `created_at`, `updated_at`)
41. **`notifications`** (`id UUID PK`, `user_id UUID -> profiles`, `category TEXT`, `title TEXT`, `body TEXT`, `target_route TEXT`, `dedupe_key TEXT UNIQUE`, `scheduled_for TIMESTAMPTZ`, `sent_at TIMESTAMPTZ`, `read_at TIMESTAMPTZ`, `status` (`pending|sent|failed|dismissed|snoozed`), `retry_count INT DEFAULT 0`, `created_at`)

## 2. Transactional Server RPCs
- `complete_habit_tx(p_habit_id, p_log_date, p_status, p_actual_value)`: Validates ownership, inserts/updates `habit_logs`, computes server-side XP & coin deltas using idempotency keys in `xp_transactions`/`coin_transactions`, updates `character_profiles` level & evolution stage, checks all-daily-completed bonus, checks comeback bonus, and evaluates unlockable achievements atomically.
- `undo_habit_tx(p_habit_id, p_log_date)`: Reverts completion and inserts negative compensating ledger entries so XP/coins remain exact and auditable.
- `purchase_shop_item_tx(p_item_id, p_category, p_cost_coins)`: Atomically validates sufficient coins, deducts via `coin_transactions`, and grants ownership in `character_inventory`.
- `create_duo_room_tx(p_name)` & `join_duo_room_by_code_tx(p_code)`: Validates expiring SHA-256 hashed invite code, enforces 2-member room cap, creates `room_members`, and prevents IDOR.
- `get_duo_partner_summary()`: The ONLY cross-user query; strictly returns partner's character name & appearance, plus level/challenge % ONLY when explicitly opted in via `sharing_preferences`.
