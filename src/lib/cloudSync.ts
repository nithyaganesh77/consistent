import { supabase } from '@/lib/supabase';
import { deletePrivateMedia, getExpiringSignedMediaUrl } from '@/lib/storage';
import { clearOfflineQueueItem, enqueueOfflineAction, getOfflineQueue } from '@/lib/offlineDb';
import { INITIAL_PINTEREST_BOARDS } from '@/data/posterCategories';
import { DEFAULT_TIMEZONE } from '@/lib/timezone';
import { DEFAULT_AI_PREFERENCES } from '@/lib/nativeAndroid';
import { normalizeBanditState } from '@/lib/banditRl';
import type {
  AiInterventionEvent,
  AiInterventionOutcome,
  AiLearningState,
  AiModelVersionSnapshot,
  AiPreferences,
  AppNotification,
  ChallengeItem,
  CharacterCustomization,
  CharacterStyle,
  ComebackLog,
  DailyPlan,
  DailyReflection,
  DistractionDailySummary,
  EvolutionStage,
  FocusSession,
  FutureSelfMessage,
  Habit,
  HabitDifficulty,
  HabitFrequency,
  HabitLog,
  HabitLogStatus,
  HabitType,
  MotivationVaultItem,
  NavTab,
  NotificationPreferences,
  PersonalCommitment,
  PersonalReward,
  PinterestBoardItem,
  PinterestPinItem,
  PosterHistoryEntry,
  RoutineSlot,
  TrackedDistractionApp,
  UserWorkspaceData,
  VisionBoardItem,
  VisionBoardMilestone,
  WakeupLog,
} from '@/types/domain';

type AnyRow = Record<string, unknown>;

const DEFAULT_CUSTOMIZATION: CharacterCustomization = {
  primaryColor: '#10b981',
  accentColor: '#a855f7',
  hairstyle: 'spiky',
  outfit: 'starter-cloak',
  armor: 'none',
  helmet: 'none',
  accessory: 'none',
  background: 'cyber-grid',
  energyEffect: 'none',
  pose: 'confident',
};

const DEFAULT_NOTIF_CATEGORIES: NotificationPreferences['categories'] = {
  morning_motivation: true,
  wakeup_checkin: true,
  habit_reminders: true,
  comeback_reminders: true,
  bedtime_reminders: true,
  evening_reflection: true,
  future_self: true,
  challenge_milestones: true,
  weekly_summary: true,
};

function hhmm(val: unknown, fallback: string): string {
  if (typeof val === 'string' && val.length >= 5) return val.slice(0, 5);
  return fallback;
}

function asStringArray(val: unknown, fallback: string[] = []): string[] {
  return Array.isArray(val) ? val.map(String) : fallback;
}

function asNumberArray(val: unknown, fallback: number[] = []): number[] {
  return Array.isArray(val) ? val.map(Number) : fallback;
}

/**
 * Authoritative cloud hydration from Supabase PostgreSQL + short-lived signed URLs
 * for private Storage objects. Enables seamless cross-device persistence.
 */
export async function hydrateWorkspaceFromSupabase(
  userId: string,
  username: string,
  fallbackName: string
): Promise<UserWorkspaceData | null> {
  if (!supabase) return null;

  const [
    profileRes,
    settingsRes,
    sharingRes,
    charRes,
    invRes,
    habitsRes,
    schedRes,
    schedVerRes,
    logsRes,
    wakeRes,
    sleepRes,
    xpRes,
    coinRes,
    achRes,
    prewRes,
    pinsRes,
    boardsRes,
    favRes,
    histRes,
    vaultRes,
    visItemsRes,
    futRes,
    commRes,
    focusRes,
    chalRes,
    chalMemRes,
    plansRes,
    reflRes,
    cbRes,
    notifPrefRes,
    notifRes,
  ] = await Promise.all([
    supabase.from('profiles').select('*').eq('id', userId).maybeSingle(),
    supabase.from('user_settings').select('*').eq('user_id', userId).maybeSingle(),
    supabase.from('sharing_preferences').select('*').eq('user_id', userId).maybeSingle(),
    supabase.from('character_profiles').select('*').eq('user_id', userId).maybeSingle(),
    supabase.from('character_inventory').select('*').eq('user_id', userId),
    supabase.from('habits').select('*').eq('user_id', userId).order('sort_order', { ascending: true }),
    supabase.from('habit_schedules').select('*').eq('user_id', userId),
    supabase.from('habit_schedule_versions').select('*').eq('user_id', userId).order('version_number', { ascending: true }),
    supabase.from('habit_logs').select('*').eq('user_id', userId),
    supabase.from('wakeup_logs').select('*').eq('user_id', userId),
    supabase.from('sleep_logs').select('*').eq('user_id', userId),
    supabase.from('xp_transactions').select('*').eq('user_id', userId).order('created_at', { ascending: true }),
    supabase.from('coin_transactions').select('*').eq('user_id', userId).order('created_at', { ascending: true }),
    supabase.from('user_achievements').select('*').eq('user_id', userId),
    supabase.from('personal_rewards').select('*').eq('user_id', userId),
    supabase.from('pinterest_pins').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
    supabase.from('pinterest_boards').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
    supabase.from('poster_favorites').select('*').eq('user_id', userId),
    supabase.from('poster_display_history').select('*').eq('user_id', userId).order('displayed_at', { ascending: false }).limit(50),
    supabase.from('motivation_items').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
    supabase.from('vision_board_items').select('*').eq('user_id', userId).order('sort_order', { ascending: true }),
    supabase.from('future_self_messages').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
    supabase.from('personal_commitments').select('*').eq('user_id', userId).order('created_at', { ascending: false }),
    supabase.from('focus_sessions').select('*').eq('user_id', userId).order('started_at', { ascending: false }),
    supabase.from('challenges').select('*').eq('created_by', userId).order('created_at', { ascending: false }),
    supabase.from('challenge_members').select('*').eq('user_id', userId),
    supabase.from('daily_plans').select('*').eq('user_id', userId),
    supabase.from('daily_reflections').select('*').eq('user_id', userId).order('reflection_date', { ascending: false }),
    supabase.from('comeback_logs').select('*').eq('user_id', userId),
    supabase.from('notification_preferences').select('*').eq('user_id', userId).maybeSingle(),
    supabase.from('notifications').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(30),
  ]);

  if (profileRes.error && !profileRes.data) {
    throw new Error(profileRes.error.message);
  }

  const p = (profileRes.data as AnyRow | null) ?? {};
  const s = (settingsRes.data as AnyRow | null) ?? {};
  const sp = (sharingRes.data as AnyRow | null) ?? {};
  const cp = (charRes.data as AnyRow | null) ?? {};
  const np = (notifPrefRes.data as AnyRow | null) ?? {};

  const schedMap = new Map<string, AnyRow>();
  for (const row of (schedRes.data as AnyRow[] | null) ?? []) {
    schedMap.set(String(row.habit_id), row);
  }

  const verMap = new Map<string, AnyRow[]>();
  for (const row of (schedVerRes.data as AnyRow[] | null) ?? []) {
    const hid = String(row.habit_id);
    verMap.set(hid, [...(verMap.get(hid) ?? []), row]);
  }

  const habits: Habit[] = ((habitsRes.data as AnyRow[] | null) ?? []).map((row) => {
    const sc = schedMap.get(String(row.id)) ?? {};
    const vers = verMap.get(String(row.id)) ?? [];
    return {
      id: String(row.id),
      userId,
      name: String(row.name ?? 'Habit'),
      icon: String(row.icon ?? 'target'),
      color: String(row.color ?? '#10b981'),
      description: String(row.description ?? ''),
      habitType: (row.habit_type as HabitType) || 'boolean',
      targetValue: Number(row.target_value ?? 1),
      targetUnit: String(row.target_unit ?? 'times'),
      difficulty: (row.difficulty as HabitDifficulty) || 'normal',
      xpReward: Number(row.xp_reward ?? 10),
      personalReason: String(row.personal_reason ?? ''),
      posterCategory: String(row.poster_category ?? 'discipline'),
      minimumVersion: String(row.minimum_version ?? ''),
      isPriority: Boolean(row.is_priority),
      sortOrder: Number(row.sort_order ?? 0),
      frequencyType: (sc.frequency_type as HabitFrequency) || 'daily',
      weekdays: asNumberArray(sc.weekdays, [0, 1, 2, 3, 4, 5, 6]),
      weeklyTargetCount: Number(sc.weekly_target_count ?? 7),
      targetTime: sc.target_time ? hhmm(sc.target_time, '07:00') : undefined,
      reminderTime: sc.reminder_time ? hhmm(sc.reminder_time, '07:00') : undefined,
      routineSlot: (sc.routine_slot as RoutineSlot) || 'anytime',
      plannedRestDays: asNumberArray(sc.planned_rest_days, []),
      scheduleVersions: vers.map((v) => {
        const snap = (v.schedule_snapshot as AnyRow | null) ?? {};
        return {
          versionNumber: Number(v.version_number ?? 1),
          validFrom: String(v.valid_from ?? ''),
          validUntil: v.valid_until ? String(v.valid_until) : undefined,
          frequencyType: (snap.frequencyType as HabitFrequency) || 'daily',
          weekdays: asNumberArray(snap.weekdays, [0, 1, 2, 3, 4, 5, 6]),
          plannedRestDays: asNumberArray(snap.plannedRestDays, []),
          targetTime: snap.targetTime ? String(snap.targetTime) : undefined,
        };
      }),
      archivedAt: row.archived_at ? String(row.archived_at) : null,
      createdAt: String(row.created_at ?? new Date().toISOString()),
    };
  });

  const habitLogs: HabitLog[] = ((logsRes.data as AnyRow[] | null) ?? []).map((l) => ({
    id: String(l.id),
    habitId: String(l.habit_id),
    userId,
    logDate: String(l.log_date),
    status: (l.status as HabitLogStatus) || 'pending',
    actualValue: Number(l.actual_value ?? 0),
    xpAwarded: Number(l.xp_awarded ?? 0),
    completedAt: l.completed_at ? String(l.completed_at) : undefined,
    notes: l.notes ? String(l.notes) : undefined,
  }));

  const sleepMap = new Map<string, AnyRow>();
  for (const sl of (sleepRes.data as AnyRow[] | null) ?? []) {
    sleepMap.set(String(sl.sleep_date), sl);
  }

  const wakeupLogs: WakeupLog[] = await Promise.all(
    ((wakeRes.data as AnyRow[] | null) ?? []).map(async (w) => {
      const sl = sleepMap.get(String(w.wake_date));
      const photoStoragePath = w.photo_storage_path ? String(w.photo_storage_path) : undefined;
      const signed = photoStoragePath ? await getExpiringSignedMediaUrl(photoStoragePath) : null;
      return {
        id: String(w.id),
        userId,
        wakeDate: String(w.wake_date),
        targetWakeTime: hhmm(w.target_wake_time, '06:00'),
        actualCheckinAt: String(w.actual_checkin_at),
        selfReportedWakeTime: w.self_reported_wake_time ? hhmm(w.self_reported_wake_time, '') : undefined,
        onTime: Boolean(w.on_time),
        withinGrace: Boolean(w.within_grace),
        sleepDurationMinutes: sl?.duration_minutes ? Number(sl.duration_minutes) : undefined,
        bedtimeAt: sl?.bedtime_at ? String(sl.bedtime_at) : undefined,
        photoStoragePath,
        photoDataUrl: signed ?? undefined,
        xpAwarded: Number(w.xp_awarded ?? 0),
        notes: w.notes ? String(w.notes) : undefined,
      };
    })
  );

  const motivationVault: MotivationVaultItem[] = await Promise.all(
    ((vaultRes.data as AnyRow[] | null) ?? []).map(async (v) => {
      const storagePath = v.storage_path ? String(v.storage_path) : undefined;
      const signed = storagePath ? await getExpiringSignedMediaUrl(storagePath) : null;
      return {
        id: String(v.id),
        itemType: (v.item_type as MotivationVaultItem['itemType']) || 'quote',
        title: String(v.title ?? ''),
        contentText: String(v.content_text ?? ''),
        externalUrl: v.external_url ? String(v.external_url) : undefined,
        storagePath,
        mediaDataUrl: signed ?? undefined,
        categorySlug: String(v.category_slug ?? 'discipline'),
        collectionName: String(v.collection_name ?? 'My Vault'),
        linkedHabitId: v.linked_habit_id ? String(v.linked_habit_id) : undefined,
        isFavorite: Boolean(v.is_favorite),
        fileSizeBytes: Number(v.file_size_bytes ?? 0),
        createdAt: String(v.created_at ?? new Date().toISOString()),
      };
    })
  );

  const visionBoardItems: VisionBoardItem[] = await Promise.all(
    ((visItemsRes.data as AnyRow[] | null) ?? []).map(async (v) => {
      const storagePath = v.storage_path ? String(v.storage_path) : undefined;
      const signed = storagePath ? await getExpiringSignedMediaUrl(storagePath) : null;
      return {
        id: String(v.id),
        category: String(v.category ?? 'Dream Career'),
        itemType: (v.item_type as VisionBoardItem['itemType']) || 'quote',
        title: String(v.title ?? ''),
        caption: String(v.caption ?? ''),
        externalUrl: v.external_url ? String(v.external_url) : undefined,
        storagePath,
        mediaDataUrl: signed ?? undefined,
        targetDate: v.target_date ? String(v.target_date) : undefined,
        milestones: (Array.isArray(v.milestones) ? v.milestones : []) as VisionBoardMilestone[],
        progressPercent: Number(v.progress_percent ?? 0),
        sortOrder: Number(v.sort_order ?? 0),
        showInMorning: Boolean(v.show_in_morning ?? true),
        createdAt: String(v.created_at ?? new Date().toISOString()),
      };
    })
  );

  const futureSelfMessages: FutureSelfMessage[] = await Promise.all(
    ((futRes.data as AnyRow[] | null) ?? []).map(async (m) => {
      const storagePath = m.storage_path ? String(m.storage_path) : undefined;
      const signed = storagePath ? await getExpiringSignedMediaUrl(storagePath) : null;
      return {
        id: String(m.id),
        promptKey: String(m.prompt_key ?? 'custom'),
        title: String(m.title ?? ''),
        bodyText: String(m.body_text ?? ''),
        mediaType: (m.media_type as FutureSelfMessage['mediaType']) || 'letter',
        storagePath,
        mediaDataUrl: signed ?? undefined,
        externalUrl: m.external_url ? String(m.external_url) : undefined,
        revisitAfterDays: (Number(m.revisit_after_days ?? 30) as FutureSelfMessage['revisitAfterDays']),
        revisitDate: String(m.revisit_date),
        revisitedAt: m.revisited_at ? String(m.revisited_at) : undefined,
        createdAt: String(m.created_at ?? new Date().toISOString()),
      };
    })
  );

  const chalMemMap = new Map<string, AnyRow>();
  for (const cm of (chalMemRes.data as AnyRow[] | null) ?? []) {
    chalMemMap.set(String(cm.challenge_id), cm);
  }

  const challenges: ChallengeItem[] = ((chalRes.data as AnyRow[] | null) ?? []).map((c) => {
    const cm = chalMemMap.get(String(c.id));
    const count = Number(cm?.completed_days ?? 0);
    return {
      id: String(c.id),
      name: String(c.name ?? ''),
      description: String(c.description ?? ''),
      durationDays: Number(c.duration_days ?? 21),
      startDate: String(c.start_date),
      endDate: String(c.end_date),
      personalGoals: asStringArray(c.personal_goals),
      dailyMissionIds: asStringArray(c.daily_mission_ids),
      sharedWithDuoRoom: Boolean(c.duo_room_id),
      completedDates: Array.from({ length: count }, (_, i) => `day-${i + 1}`),
      status: (c.status as ChallengeItem['status']) || 'active',
      certificateIssuedAt: cm?.certificate_issued_at ? String(cm.certificate_issued_at) : undefined,
    };
  });

  const boards: PinterestBoardItem[] = ((boardsRes.data as AnyRow[] | null) ?? []).map((b) => ({
    id: String(b.id),
    boardUrl: String(b.board_url),
    title: String(b.title ?? 'Motivation Board'),
    categorySlug: String(b.category_slug ?? 'discipline'),
    createdAt: String(b.created_at ?? new Date().toISOString()),
  }));

  const seenPinKeys = new Set<string>();
  const pins: PinterestPinItem[] = ((pinsRes.data as AnyRow[] | null) ?? [])
    .map((pin) => ({
      id: String(pin.id),
      pinUrl: String(pin.pin_url),
      pinId: String(pin.pin_id ?? ''),
      title: String(pin.title ?? ''),
      categorySlug: String(pin.category_slug ?? 'discipline'),
      collectionName: String(pin.collection_name ?? 'My Posters'),
      creatorAttribution: pin.creator_attribution ? String(pin.creator_attribution) : undefined,
      sourceBoardUrl: pin.source_board_url ? String(pin.source_board_url) : undefined,
      linkedHabitId: pin.linked_habit_id ? String(pin.linked_habit_id) : undefined,
      isAvailable: Boolean(pin.is_available ?? true),
      createdAt: String(pin.created_at ?? new Date().toISOString()),
    }))
    .filter((pin) => {
      const k = pin.pinId || pin.pinUrl;
      if (seenPinKeys.has(k)) return false;
      seenPinKeys.add(k);
      return true;
    });

  const favoritePosters: string[] = ((favRes.data as AnyRow[] | null) ?? []).map(
    (f) => `${String(f.poster_type)}:${String(f.poster_ref_id)}`
  );

  const posterHistory: PosterHistoryEntry[] = ((histRes.data as AnyRow[] | null) ?? []).map((h) => ({
    posterType: h.poster_type === 'pin' ? 'pin' : 'offline_card',
    posterRefId: String(h.poster_ref_id),
    categorySlug: String(h.category_slug),
    contextReason: String(h.context_reason ?? ''),
    displayedOn: String(h.displayed_on),
    displayedAt: String(h.displayed_at),
  }));

  const commitments: PersonalCommitment[] = ((commRes.data as AnyRow[] | null) ?? []).map((c) => ({
    id: String(c.id),
    statement: String(c.statement ?? ''),
    priorityHabits: asStringArray(c.priority_habits),
    personalReasons: asStringArray(c.personal_reasons),
    startDate: String(c.start_date),
    durationDays: Number(c.duration_days ?? 30),
    completionReward: String(c.completion_reward ?? ''),
    showInMorning: Boolean(c.show_in_morning ?? true),
    isActive: Boolean(c.is_active ?? true),
    updatedAt: String(c.updated_at ?? c.created_at ?? new Date().toISOString()),
  }));

  const focusSessions: FocusSession[] = ((focusRes.data as AnyRow[] | null) ?? []).map((f) => ({
    id: String(f.id),
    habitId: f.habit_id ? String(f.habit_id) : undefined,
    mode: (f.mode as FocusSession['mode']) || 'pomodoro_25',
    plannedMinutes: Number(f.planned_minutes ?? 25),
    actualMinutes: Number(f.actual_minutes ?? 0),
    startedAt: String(f.started_at),
    endedAt: f.ended_at ? String(f.ended_at) : undefined,
    completed: Boolean(f.completed),
    xpAwarded: Number(f.xp_awarded ?? 0),
  }));

  const dailyPlans: DailyPlan[] = ((plansRes.data as AnyRow[] | null) ?? []).map((d) => ({
    planDate: String(d.plan_date),
    topThreeGoals: asStringArray(d.top_three_goals),
    morningRoutineCompletedAt: d.morning_routine_completed_at ? String(d.morning_routine_completed_at) : undefined,
    notes: d.notes ? String(d.notes) : undefined,
  }));

  const dailyReflections: DailyReflection[] = ((reflRes.data as AnyRow[] | null) ?? []).map((r) => ({
    reflectionDate: String(r.reflection_date),
    accomplished: String(r.accomplished ?? ''),
    obstacles: String(r.obstacles ?? ''),
    proudOf: String(r.proud_of ?? ''),
    improveTomorrow: String(r.improve_tomorrow ?? ''),
    tomorrowTopTask: String(r.tomorrow_top_task ?? ''),
    energyRating: Number(r.energy_rating ?? 4),
    focusRating: Number(r.focus_rating ?? 4),
    moodRating: Number(r.mood_rating ?? 4),
    satisfactionRating: Number(r.satisfaction_rating ?? 4),
    createdAt: String(r.created_at ?? new Date().toISOString()),
  }));

  const comebackLogs: ComebackLog[] = ((cbRes.data as AnyRow[] | null) ?? []).map((c) => ({
    id: String(c.id),
    missedDate: String(c.missed_date),
    comebackDate: String(c.comeback_date),
    recoveryDays: Number(c.recovery_days ?? 1),
    comebackHabitId: c.comeback_habit_id ? String(c.comeback_habit_id) : undefined,
    xpAwarded: Number(c.xp_awarded ?? 20),
  }));

  const personalRewards: PersonalReward[] = ((prewRes.data as AnyRow[] | null) ?? []).map((r) => ({
    id: String(r.id),
    title: String(r.title ?? ''),
    description: String(r.description ?? ''),
    costCoins: Number(r.cost_coins ?? 100),
    milestoneDescription: String(r.milestone_description ?? ''),
    redeemedCount: Number(r.redeemed_count ?? 0),
    lastRedeemedAt: r.last_redeemed_at ? String(r.last_redeemed_at) : undefined,
  }));

  const notifications: AppNotification[] = ((notifRes.data as AnyRow[] | null) ?? []).map((n) => {
    const route = String(n.target_route ?? '/home').replace(/^\//, '') as NavTab;
    const targetTab: NavTab = ['home', 'missions', 'progress', 'motivation', 'profile'].includes(route)
      ? route
      : 'home';
    return {
      id: String(n.id),
      category: String(n.category ?? 'habit_reminders'),
      title: String(n.title ?? 'DUO Reminder'),
      body: String(n.body ?? ''),
      targetTab,
      createdAt: String(n.created_at ?? new Date().toISOString()),
      readAt: n.read_at ? String(n.read_at) : undefined,
    };
  });

  return {
    profile: {
      id: userId,
      username: String(p.username ?? username ?? 'warrior'),
      recoveryEmail: p.recovery_email ? String(p.recovery_email) : undefined,
      recoveryEmailVerified: Boolean(p.recovery_email_verified),
      displayName: String(p.display_name ?? fallbackName ?? 'Warrior'),
      timezone: String(p.timezone ?? DEFAULT_TIMEZONE),
      disciplineWhy: String(p.discipline_why ?? ''),
      biggestGoal: String(p.biggest_goal ?? ''),
      struggleHabits: asStringArray(p.struggle_habits),
      currentWakeTime: hhmm(p.current_wake_time, '08:00'),
      targetWakeTime: hhmm(p.target_wake_time, '06:00'),
      distractions: asStringArray(p.distractions),
      dreamLife: String(p.dream_life ?? ''),
      posterInterests: asStringArray(p.poster_interests, ['discipline', 'consistency', 'wake-up-early']),
      onboardingCompleted: Boolean(p.onboarding_completed),
      easyModeActive: Boolean(p.easy_mode_active),
      createdAt: String(p.created_at ?? new Date().toISOString()),
    },
    settings: {
      theme: s.theme === 'light' ? 'light' : 'dark',
      reducedMotion: Boolean(s.reduced_motion),
      disableExternalEmbeds: Boolean(s.disable_external_embeds),
      storageBudgetMb: Number(s.storage_budget_mb ?? 500),
      gracePeriodMinutes: Number(s.grace_period_minutes ?? 15),
      bedtimeTarget: hhmm(s.bedtime_target, '22:30'),
      activeShopTheme: String(s.active_shop_theme ?? 'obsidian-emerald'),
    },
    sharingPreferences: {
      shareCharacterLevel: Boolean(sp.share_character_level),
      shareChallengeProgress: Boolean(sp.share_challenge_progress),
    },
    character: {
      userId,
      characterName: String(cp.character_name ?? p.display_name ?? 'Kairo'),
      style: (cp.style as CharacterStyle) || 'cyberpunk_hero',
      level: Number(cp.level ?? 1),
      totalXp: Number(cp.total_xp ?? 0),
      coins: Number(cp.coins ?? 0),
      evolutionStage: (cp.evolution_stage as EvolutionStage) || 'Beginner',
      customization: {
        ...DEFAULT_CUSTOMIZATION,
        ...((cp.customization as Partial<CharacterCustomization> | null) ?? {}),
      },
    },
    inventory: ((invRes.data as AnyRow[] | null) ?? []).map((i) => String(i.item_id)),
    habits,
    habitLogs,
    wakeupLogs,
    xpTransactions: ((xpRes.data as AnyRow[] | null) ?? []).map((tx) => ({
      id: String(tx.id),
      userId,
      amount: Number(tx.amount ?? 0),
      sourceType: String(tx.source_type ?? ''),
      sourceId: tx.source_id ? String(tx.source_id) : undefined,
      idempotencyKey: String(tx.idempotency_key ?? ''),
      description: String(tx.description ?? ''),
      createdAt: String(tx.created_at ?? new Date().toISOString()),
    })),
    coinTransactions: ((coinRes.data as AnyRow[] | null) ?? []).map((tx) => ({
      id: String(tx.id),
      userId,
      amount: Number(tx.amount ?? 0),
      sourceType: String(tx.source_type ?? ''),
      sourceId: tx.source_id ? String(tx.source_id) : undefined,
      idempotencyKey: String(tx.idempotency_key ?? ''),
      description: String(tx.description ?? ''),
      createdAt: String(tx.created_at ?? new Date().toISOString()),
    })),
    unlockedAchievements: ((achRes.data as AnyRow[] | null) ?? []).map((a) => ({
      achievementId: String(a.achievement_id),
      unlockedAt: String(a.unlocked_at),
    })),
    personalRewards,
    pinterestPins: pins,
    pinterestBoards: boards.length > 0 ? boards : [...INITIAL_PINTEREST_BOARDS],
    favoritePosters,
    posterHistory,
    motivationVault,
    visionBoardItems,
    futureSelfMessages,
    commitments,
    focusSessions,
    challenges,
    dailyPlans,
    dailyReflections,
    comebackLogs,
    notificationPrefs: {
      enabled: Boolean(np.enabled ?? true),
      morningMotivationTime: hhmm(np.morning_motivation_time, '06:30'),
      eveningReflectionTime: hhmm(np.evening_reflection_time, '21:30'),
      bedtimeReminderTime: hhmm(np.bedtime_reminder_time, '22:15'),
      quietHoursStart: hhmm(np.quiet_hours_start, '23:00'),
      quietHoursEnd: hhmm(np.quiet_hours_end, '05:30'),
      categories: {
        ...DEFAULT_NOTIF_CATEGORIES,
        ...((np.categories as Partial<NotificationPreferences['categories']> | null) ?? {}),
      },
    },
    notifications,
    ...(await hydrateOptionalAiTables(userId)),
  };
}

async function hydrateOptionalAiTables(userId: string): Promise<{
  aiPreferences: AiPreferences;
  distractionSummaries: DistractionDailySummary[];
  aiInterventionEvents: AiInterventionEvent[];
  aiInterventionOutcomes: AiInterventionOutcome[];
  aiLearningState: AiLearningState;
  aiModelVersions: AiModelVersionSnapshot[];
}> {
  const fallback = {
    aiPreferences: { ...DEFAULT_AI_PREFERENCES },
    distractionSummaries: [] as DistractionDailySummary[],
    aiInterventionEvents: [] as AiInterventionEvent[],
    aiInterventionOutcomes: [] as AiInterventionOutcome[],
    aiLearningState: normalizeBanditState(null),
    aiModelVersions: [] as AiModelVersionSnapshot[],
  };
  if (!supabase) return fallback;

  try {
    const [aiPrefR, distDayR, distHrR, evR, outR, learnR, verR] = await Promise.all([
      supabase.from('ai_preferences').select('*').eq('user_id', userId).maybeSingle(),
      supabase.from('distraction_daily_summaries').select('*').eq('user_id', userId).order('summary_date', { ascending: false }).limit(90),
      supabase.from('distraction_hourly_summaries').select('*').eq('user_id', userId).order('summary_date', { ascending: false }).limit(168),
      supabase.from('ai_intervention_events').select('*').eq('user_id', userId).order('created_at', { ascending: false }).limit(120),
      supabase.from('ai_intervention_outcomes').select('*').eq('user_id', userId).order('observed_at', { ascending: false }).limit(120),
      supabase.from('ai_learning_state').select('*').eq('user_id', userId).maybeSingle(),
      supabase.from('ai_model_versions').select('*').eq('user_id', userId).order('version_number', { ascending: false }).limit(10),
    ]);

    const ap = (aiPrefR.data as AnyRow | null) ?? null;
    const aiPreferences: AiPreferences = ap
      ? {
          distractionTrackingEnabled: Boolean(ap.distraction_tracking_enabled),
          aiPersonalizationEnabled: ap.ai_personalization_enabled !== false,
          cloudSyncAiEnabled: Boolean(ap.cloud_sync_ai_enabled),
          maxRemindersPerDay: Number(ap.max_reminders_per_day ?? 5),
          approvedReminderWindows: asStringArray(ap.approved_reminder_windows).length > 0
            ? asStringArray(ap.approved_reminder_windows)
            : DEFAULT_AI_PREFERENCES.approvedReminderWindows,
          distractingApps: Array.isArray(ap.distracting_apps) && ap.distracting_apps.length > 0
            ? (ap.distracting_apps as TrackedDistractionApp[])
            : DEFAULT_AI_PREFERENCES.distractingApps,
          preferredMotivationStyles: asStringArray(ap.preferred_motivation_styles).length > 0
            ? asStringArray(ap.preferred_motivation_styles)
            : DEFAULT_AI_PREFERENCES.preferredMotivationStyles,
          retentionDays: Number(ap.retention_days ?? 90),
        }
      : fallback.aiPreferences;

    const hourlyByDate = new Map<string, DistractionDailySummary['hourlyBreakdown']>();
    for (const h of (distHrR.data as AnyRow[] | null) ?? []) {
      const dt = String(h.summary_date);
      const list = hourlyByDate.get(dt) ?? [];
      list.push({
        hourOfDay: Number(h.hour_of_day ?? 0),
        distractionMinutes: Number(h.distraction_minutes ?? 0),
        openingsCount: Number(h.openings_count ?? 0),
        focusMinutes: Number(h.focus_minutes ?? 0),
      });
      hourlyByDate.set(dt, list);
    }

    const distractionSummaries: DistractionDailySummary[] = ((distDayR.data as AnyRow[] | null) ?? []).map((d) => ({
      summaryDate: String(d.summary_date),
      totalDistractionMinutes: Number(d.total_distraction_minutes ?? 0),
      distractingOpenings: Number(d.distracting_openings ?? 0),
      appSwitches: Number(d.app_switches ?? 0),
      socialMediaMinutes: Number(d.social_media_minutes ?? 0),
      focusDistractionOpenings: Number(d.focus_distraction_openings ?? 0),
      focusDistractionMinutes: Number(d.focus_distraction_minutes ?? 0),
      firstDistractionAfterWakeTime: d.first_distraction_after_wake_time ? String(d.first_distraction_after_wake_time).slice(0, 5) : null,
      peakDistractionHour: typeof d.peak_distraction_hour === 'number' ? d.peak_distraction_hour : null,
      avgSessionMinutes: Number(d.avg_session_minutes ?? 0),
      topDistractingApp: d.top_distracting_app ? String(d.top_distracting_app) : null,
      appBreakdown: Array.isArray(d.app_breakdown) ? (d.app_breakdown as DistractionDailySummary['appBreakdown']) : [],
      hourlyBreakdown: hourlyByDate.get(String(d.summary_date)) ?? [],
      dataSource: (d.data_source as DistractionDailySummary['dataSource']) || 'unavailable',
      updatedAt: String(d.updated_at ?? new Date().toISOString()),
    }));

    const aiInterventionEvents: AiInterventionEvent[] = ((evR.data as AnyRow[] | null) ?? []).map((e) => ({
      decisionId: String(e.decision_id),
      actionId: String(e.action_id) as AiInterventionEvent['actionId'],
      selectionProbability: Number(e.selection_probability ?? 0.5),
      algorithm: String(e.algorithm ?? 'linucb_thompson_hybrid'),
      modelVersion: Number(e.model_version ?? 1),
      contextFeatures: Array.isArray(e.context_features) ? (e.context_features as number[]) : [],
      contextSummary: String(e.context_summary ?? ''),
      observationWindowMinutes: Number(e.observation_window_minutes ?? 120),
      wasExploration: Boolean(e.was_exploration),
      createdAt: String(e.created_at ?? new Date().toISOString()),
    }));

    const aiInterventionOutcomes: AiInterventionOutcome[] = ((outR.data as AnyRow[] | null) ?? []).map((o) => ({
      decisionId: String(o.decision_id),
      habitCompleted: Boolean(o.habit_completed),
      focusCompleted: Boolean(o.focus_completed),
      minimumStarted: Boolean(o.minimum_started),
      comebackCompleted: Boolean(o.comeback_completed),
      userFeedback: (o.user_feedback as AiInterventionOutcome['userFeedback']) || 'none',
      rawReward: Number(o.raw_reward ?? 0),
      normalizedReward: Number(o.normalized_reward ?? 0),
      observedAt: String(o.observed_at ?? new Date().toISOString()),
    }));

    const lr = learnR.data as AnyRow | null;
    const aiLearningState = normalizeBanditState(
      lr?.parameters && typeof lr.parameters === 'object' ? (lr.parameters as AiLearningState) : null
    );

    const aiModelVersions: AiModelVersionSnapshot[] = ((verR.data as AnyRow[] | null) ?? []).map((v) => ({
      versionNumber: Number(v.version_number ?? 1),
      algorithm: String(v.algorithm ?? 'linucb_thompson_hybrid'),
      totalObservations: Number(v.total_observations ?? 0),
      parametersSnapshot: normalizeBanditState(v.parameters_snapshot as AiLearningState),
      notes: String(v.notes ?? ''),
      createdAt: String(v.created_at ?? new Date().toISOString()),
    }));

    return {
      aiPreferences,
      distractionSummaries,
      aiInterventionEvents,
      aiInterventionOutcomes,
      aiLearningState,
      aiModelVersions,
    };
  } catch {
    return fallback;
  }
}

/**
 * Executes a single cloud mutation against Supabase PostgreSQL / RPCs.
 * Throws on failure so the caller can safely persist it into the IndexedDB offline retry queue.
 */
export async function executeCloudMutation(
  action: string,
  payload: Record<string, unknown>
): Promise<void> {
  if (!supabase) return;

  switch (action) {
    case 'upsert_profile': {
      const { error } = await supabase.from('profiles').upsert(payload);
      if (error) throw error;
      return;
    }
    case 'upsert_settings': {
      const { error } = await supabase.from('user_settings').upsert(payload);
      if (error) throw error;
      return;
    }
    case 'upsert_notification_prefs': {
      const { error } = await supabase.from('notification_preferences').upsert(payload);
      if (error) throw error;
      return;
    }
    case 'upsert_character': {
      const { error } = await supabase.from('character_profiles').upsert(payload);
      if (error) throw error;
      return;
    }
    case 'upsert_habit': {
      const h = payload.habit as Habit;
      const { error: hErr } = await supabase.from('habits').upsert({
        id: h.id,
        user_id: h.userId,
        name: h.name,
        icon: h.icon,
        color: h.color,
        description: h.description,
        habit_type: h.habitType,
        target_value: h.targetValue,
        target_unit: h.targetUnit,
        difficulty: h.difficulty,
        xp_reward: h.xpReward,
        personal_reason: h.personalReason,
        poster_category: h.posterCategory,
        minimum_version: h.minimumVersion,
        is_priority: h.isPriority,
        sort_order: h.sortOrder,
        archived_at: h.archivedAt ?? null,
      });
      if (hErr) throw hErr;
      const { error: sErr } = await supabase.from('habit_schedules').upsert(
        {
          habit_id: h.id,
          user_id: h.userId,
          frequency_type: h.frequencyType,
          weekdays: h.weekdays,
          weekly_target_count: h.weeklyTargetCount,
          target_time: h.targetTime || null,
          reminder_time: h.reminderTime || h.targetTime || null,
          routine_slot: h.routineSlot,
          planned_rest_days: h.plannedRestDays,
        },
        { onConflict: 'habit_id' }
      );
      if (sErr) throw sErr;
      return;
    }
    case 'delete_habit': {
      const { error } = await supabase.from('habits').delete().eq('id', String(payload.habitId));
      if (error) throw error;
      return;
    }
    case 'complete_habit': {
      const { error } = await supabase.rpc('complete_habit_tx', {
        p_habit_id: payload.habitId,
        p_log_date: payload.logDate,
        p_status: payload.status,
        p_actual_value: payload.actualValue ?? 1,
      });
      if (error) throw error;
      await supabase.rpc('evaluate_my_achievements_tx');
      return;
    }
    case 'undo_habit': {
      const { error } = await supabase.rpc('undo_habit_tx', {
        p_habit_id: payload.habitId,
        p_log_date: payload.logDate,
      });
      if (error) throw error;
      return;
    }
    case 'wakeup_checkin': {
      const { error } = await supabase.rpc('record_wakeup_checkin_tx', {
        p_wake_date: payload.wakeDate,
        p_target_wake_time: payload.targetWakeTime,
        p_self_reported_wake_time: payload.selfReportedWakeTime ?? null,
        p_on_time: Boolean(payload.onTime),
        p_within_grace: Boolean(payload.withinGrace),
        p_photo_storage_path: payload.photoStoragePath ?? null,
        p_notes: payload.notes ?? '',
      });
      if (error) throw error;
      if (payload.sleepDurationMinutes) {
        await supabase.from('sleep_logs').upsert(
          {
            user_id: payload.userId,
            sleep_date: payload.wakeDate,
            duration_minutes: payload.sleepDurationMinutes,
          },
          { onConflict: 'user_id,sleep_date' }
        );
      }
      await supabase.rpc('evaluate_my_achievements_tx');
      return;
    }
    case 'record_focus_session': {
      const { error } = await supabase.rpc('record_focus_session_tx', {
        p_habit_id: payload.habitId ?? null,
        p_mode: payload.mode,
        p_planned_minutes: payload.plannedMinutes,
        p_actual_minutes: payload.actualMinutes,
        p_started_at: payload.startedAt,
        p_completed: Boolean(payload.completed),
      });
      if (error) throw error;
      await supabase.rpc('evaluate_my_achievements_tx');
      return;
    }
    case 'purchase_shop_item': {
      const { error } = await supabase.rpc('purchase_shop_item_tx', {
        p_item_id: payload.itemId,
        p_category: payload.category,
        p_cost_coins: payload.costCoins,
      });
      if (error) throw error;
      return;
    }
    case 'upsert_personal_reward': {
      const { error } = await supabase.from('personal_rewards').upsert(payload);
      if (error) throw error;
      return;
    }
    case 'delete_personal_reward': {
      const { error } = await supabase.from('personal_rewards').delete().eq('id', String(payload.id));
      if (error) throw error;
      return;
    }
    case 'upsert_pin': {
      const { error } = await supabase.from('pinterest_pins').upsert(payload, { onConflict: 'user_id,pin_url' });
      if (error) throw error;
      return;
    }
    case 'delete_pin': {
      const { error } = await supabase.from('pinterest_pins').delete().eq('id', String(payload.id));
      if (error) throw error;
      return;
    }
    case 'upsert_board': {
      const { error } = await supabase.from('pinterest_boards').upsert(payload, { onConflict: 'user_id,board_url' });
      if (error) throw error;
      return;
    }
    case 'delete_board': {
      const { error } = await supabase.from('pinterest_boards').delete().eq('id', String(payload.id));
      if (error) throw error;
      return;
    }
    case 'toggle_favorite_poster': {
      if (payload.remove) {
        const { error } = await supabase
          .from('poster_favorites')
          .delete()
          .eq('user_id', String(payload.userId))
          .eq('poster_type', String(payload.posterType))
          .eq('poster_ref_id', String(payload.posterRefId));
        if (error) throw error;
      } else {
        const { error } = await supabase.from('poster_favorites').upsert(
          {
            user_id: payload.userId,
            poster_type: payload.posterType,
            poster_ref_id: payload.posterRefId,
          },
          { onConflict: 'user_id,poster_type,poster_ref_id' }
        );
        if (error) throw error;
      }
      return;
    }
    case 'insert_poster_history': {
      const { error } = await supabase.from('poster_display_history').insert(payload);
      if (error) throw error;
      return;
    }
    case 'upsert_vault_item': {
      const { error } = await supabase.from('motivation_items').upsert(payload);
      if (error) throw error;
      return;
    }
    case 'delete_vault_item': {
      if (payload.storagePath) {
        await deletePrivateMedia(String(payload.storagePath)).catch(() => undefined);
      }
      const { error } = await supabase.from('motivation_items').delete().eq('id', String(payload.id));
      if (error) throw error;
      return;
    }
    case 'upsert_vision_item': {
      let boardId = payload.boardId as string | undefined;
      if (!boardId) {
        const { data: boards } = await supabase
          .from('vision_boards')
          .select('id')
          .eq('user_id', String(payload.user_id))
          .limit(1);
        if (boards && boards[0]) {
          boardId = String(boards[0].id);
        } else {
          const { data: created } = await supabase
            .from('vision_boards')
            .insert({ user_id: payload.user_id, title: 'My Vision Board' })
            .select('id')
            .single();
          boardId = created ? String(created.id) : undefined;
        }
      }
      if (!boardId) return;
      const row = { ...payload, board_id: boardId };
      delete (row as AnyRow).boardId;
      const { error } = await supabase.from('vision_board_items').upsert(row);
      if (error) throw error;
      return;
    }
    case 'delete_vision_item': {
      if (payload.storagePath) {
        await deletePrivateMedia(String(payload.storagePath)).catch(() => undefined);
      }
      const { error } = await supabase.from('vision_board_items').delete().eq('id', String(payload.id));
      if (error) throw error;
      return;
    }
    case 'upsert_future_message': {
      const { error } = await supabase.from('future_self_messages').upsert(payload);
      if (error) throw error;
      return;
    }
    case 'delete_future_message': {
      if (payload.storagePath) {
        await deletePrivateMedia(String(payload.storagePath)).catch(() => undefined);
      }
      const { error } = await supabase.from('future_self_messages').delete().eq('id', String(payload.id));
      if (error) throw error;
      return;
    }
    case 'upsert_commitment': {
      const { error } = await supabase.from('personal_commitments').upsert(payload);
      if (error) throw error;
      return;
    }
    case 'upsert_challenge': {
      const { error } = await supabase.from('challenges').upsert(payload);
      if (error) throw error;
      return;
    }
    case 'upsert_challenge_member': {
      const { error } = await supabase
        .from('challenge_members')
        .upsert(payload, { onConflict: 'challenge_id,user_id' });
      if (error) throw error;
      return;
    }
    case 'upsert_daily_plan': {
      const { error } = await supabase.from('daily_plans').upsert(payload, { onConflict: 'user_id,plan_date' });
      if (error) throw error;
      return;
    }
    case 'upsert_daily_reflection': {
      const { error } = await supabase
        .from('daily_reflections')
        .upsert(payload, { onConflict: 'user_id,reflection_date' });
      if (error) throw error;
      return;
    }
    case 'upsert_comeback_log': {
      const { error } = await supabase
        .from('comeback_logs')
        .upsert(payload, { onConflict: 'user_id,comeback_date' });
      if (error) throw error;
      return;
    }
    case 'dismiss_notification': {
      const { error } = await supabase
        .from('notifications')
        .update({ read_at: new Date().toISOString(), status: 'dismissed' })
        .eq('id', String(payload.id));
      if (error) throw error;
      return;
    }
    case 'snooze_notification': {
      const { error } = await supabase
        .from('notifications')
        .update({ scheduled_for: String(payload.snoozedUntil), status: 'pending' })
        .eq('id', String(payload.id));
      if (error) throw error;
      return;
    }
    case 'upsert_ai_preferences': {
      const { error } = await supabase.from('ai_preferences').upsert(payload, { onConflict: 'user_id' });
      if (error) throw error;
      return;
    }
    case 'upsert_distraction_daily': {
      const { error } = await supabase
        .from('distraction_daily_summaries')
        .upsert(payload, { onConflict: 'user_id,summary_date' });
      if (error) throw error;
      return;
    }
    case 'upsert_distraction_hourly': {
      const rows = Array.isArray(payload.rows) ? payload.rows : [];
      if (rows.length > 0) {
        const { error } = await supabase
          .from('distraction_hourly_summaries')
          .upsert(rows, { onConflict: 'user_id,summary_date,hour_of_day' });
        if (error) throw error;
      }
      return;
    }
    case 'insert_ai_intervention_event': {
      const { error } = await supabase
        .from('ai_intervention_events')
        .upsert(payload, { onConflict: 'decision_id' });
      if (error) throw error;
      return;
    }
    case 'insert_ai_intervention_outcome': {
      const { error } = await supabase
        .from('ai_intervention_outcomes')
        .upsert(payload, { onConflict: 'decision_id' });
      if (error) throw error;
      return;
    }
    case 'upsert_ai_learning_state': {
      const { error } = await supabase
        .from('ai_learning_state')
        .upsert(payload, { onConflict: 'user_id' });
      if (error) throw error;
      return;
    }
    case 'upsert_ai_model_version': {
      const { error } = await supabase
        .from('ai_model_versions')
        .upsert(payload, { onConflict: 'user_id,version_number' });
      if (error) throw error;
      return;
    }
    case 'upsert_device_notif_reg': {
      const { error } = await supabase
        .from('device_notification_registrations')
        .upsert(payload, { onConflict: 'user_id,device_id,platform' });
      if (error) throw error;
      return;
    }
    case 'clear_ai_and_distraction_data': {
      const { error } = await supabase.rpc('clear_my_ai_and_distraction_data_tx', {
        p_clear_distractions: Boolean(payload.clearDistractions),
        p_reset_rl_model: Boolean(payload.resetModel),
      });
      if (error) throw error;
      return;
    }
  }
}

/**
 * Dispatches a cloud mutation when online & Supabase-configured; otherwise enqueues it
 * into the persistent IndexedDB offline retry queue without throwing UI errors.
 */
export async function syncOrQueueCloudMutation(
  action: string,
  payload: Record<string, unknown>,
  idempotencyKey: string,
  isOnline: boolean
): Promise<{ synced: boolean; pendingCount: number }> {
  if (!supabase) return { synced: false, pendingCount: 0 };

  if (isOnline) {
    try {
      await executeCloudMutation(action, payload);
      const q = await getOfflineQueue();
      return { synced: true, pendingCount: q.length };
    } catch {
      // Fall through to persistent retry queue
    }
  }

  await enqueueOfflineAction({ action, payload, idempotencyKey });
  const q = await getOfflineQueue();
  return { synced: false, pendingCount: q.length };
}

/**
 * Replays queued offline mutations in FIFO order when connectivity returns.
 */
export async function flushOfflineMutationQueue(): Promise<{ flushed: number; remaining: number }> {
  if (!supabase) return { flushed: 0, remaining: 0 };
  const queue = (await getOfflineQueue()).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  let flushed = 0;

  for (const item of queue) {
    try {
      await executeCloudMutation(item.action, item.payload);
      await clearOfflineQueueItem(item.id);
      flushed++;
    } catch {
      // Stop on transient network failure to preserve causal order (e.g. upsert_habit before complete_habit)
      break;
    }
  }

  const remaining = (await getOfflineQueue()).length;
  return { flushed, remaining };
}
